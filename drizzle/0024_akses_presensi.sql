-- 1) Aplikasi Android (generus-mobile) dihentikan; fokus ke web PWA. Hapus semua RPC
-- public.mobile_* (drizzle/0014, 0020) agar tidak ada pintu masuk lain ke data.
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname LIKE 'mobile\_%'
  LOOP
    EXECUTE 'DROP FUNCTION ' || f.sig;
  END LOOP;
END;
$$;--> statement-breakpoint

-- 2) Tabel baru dari 0023. Di Supabase, tabel di schema public terbuka lewat PostgREST:
-- rate_limits hanya untuk koneksi server (RLS aktif tanpa kebijakan = tertutup);
-- idempotency_keys hanya milik penggunanya.
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON rate_limits FROM anon, authenticated;--> statement-breakpoint
ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON idempotency_keys FROM anon;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON idempotency_keys TO authenticated;--> statement-breakpoint
CREATE POLICY idempotency_keys_own ON idempotency_keys TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());--> statement-breakpoint

-- 3) Hak tulis presensi, dipecah dua:
--   app.attendance_writer   : siapa boleh menulis untuk (agenda, generus), tanpa melihat kunci.
--   app.can_write_attendance: writer + aturan kunci atas baris yang ADA. Setelah agenda dikunci,
--     petugas scan & admin delegasi hanya boleh menimpa baris "alpa otomatis" (sampai batas
--     pelengkapan), agar scan offline yang baru tersinkron tidak hilang.
-- Kebijakan UPDATE: baris lama dicek can_write (USING), baris baru cukup writer (WITH CHECK);
-- baris baru sudah bukan "otomatis" sehingga aturan kunci akan selalu menolaknya.
CREATE FUNCTION app.attendance_writer(p_agenda uuid, p_generus uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  a agendas%ROWTYPE;
  g generus%ROWTYPE;
BEGIN
  SELECT * INTO a FROM agendas WHERE id = p_agenda;
  SELECT * INTO g FROM generus WHERE id = p_generus;
  IF a.id IS NULL OR g.id IS NULL OR a.cancelled_at IS NOT NULL THEN
    RETURN false;
  END IF;
  IF NOT app.agenda_is_target(a, g) THEN
    RETURN false;
  END IF;
  IF app.can_manage_agenda_at(a.unit_path) OR app.is_agenda_scanner(a.id) THEN
    RETURN true;
  END IF;
  RETURN now() <= a.delegate_until AND EXISTS (
    SELECT 1 FROM unnest(app.scope_paths(ARRAY['superadmin', 'admin']::app_role[])) AS s(path)
    WHERE s.path <@ a.unit_path AND s.path @> g.unit_path
  );
END;
$$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.attendance_writer(uuid, uuid) TO authenticated;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app.can_write_attendance(p_agenda uuid, p_generus uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  a agendas%ROWTYPE;
BEGIN
  IF NOT app.attendance_writer(p_agenda, p_generus) THEN
    RETURN false;
  END IF;
  SELECT * INTO a FROM agendas WHERE id = p_agenda;
  IF a.locked_at IS NULL OR app.can_manage_agenda_at(a.unit_path) THEN
    RETURN true;
  END IF;
  RETURN EXISTS (
    SELECT 1 FROM attendance t WHERE t.agenda_id = p_agenda AND t.generus_id = p_generus AND t.method = 'otomatis'
  );
END;
$$;--> statement-breakpoint

-- Checklist (status bebas, mode "set") hanya untuk pengelola agenda & admin delegasi.
-- Petugas scan murni hanya mencatat hadir/terlambat lewat pemindai.
CREATE FUNCTION app.can_set_attendance(p_agenda uuid, p_generus uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT app.can_write_attendance(p_agenda, p_generus) AND EXISTS (
    SELECT 1 FROM agendas a JOIN generus g ON g.id = p_generus
    WHERE a.id = p_agenda AND (
      app.can_manage_agenda_at(a.unit_path) OR EXISTS (
        SELECT 1 FROM unnest(app.scope_paths(ARRAY['superadmin', 'admin']::app_role[])) AS s(path)
        WHERE s.path <@ a.unit_path AND s.path @> g.unit_path
      )
    )
  );
$$;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.can_set_attendance(uuid, uuid) TO authenticated;--> statement-breakpoint

DROP POLICY attendance_update ON attendance;--> statement-breakpoint
CREATE POLICY attendance_update ON attendance FOR UPDATE TO authenticated
  USING (app.can_write_attendance(agenda_id, generus_id))
  WITH CHECK (app.attendance_writer(agenda_id, generus_id));--> statement-breakpoint

-- Petugas scan murni tidak bisa melihat generus, jadi juga tidak melihat presensinya.
-- INSERT … ON CONFLICT DO UPDATE mewajibkan baris yang bentrok lolos kebijakan SELECT;
-- tanpa ini scan atas "alpa otomatis" gagal. Yang terlihat hanya presensi agenda tempat ia bertugas.
DROP POLICY attendance_select ON attendance;--> statement-breakpoint
CREATE POLICY attendance_select ON attendance FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM generus g WHERE g.id = attendance.generus_id) OR app.is_agenda_scanner(agenda_id)
);--> statement-breakpoint

-- 4) Pembersihan berkala (dijadwalkan pg_cron oleh scripts/db-cron.ts). Hanya pemilik.
CREATE FUNCTION app.housekeeping()
RETURNS void
LANGUAGE sql
SET search_path = public, extensions
AS $$
  DELETE FROM rate_limits WHERE window_start < now() - interval '1 day';
  DELETE FROM idempotency_keys WHERE created_at < now() - interval '7 days';
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app.housekeeping() FROM PUBLIC;
