-- Aturan jenjang baru (kategori utama generus). Jenjang sekolah hanya patokan pengelompokan:
--   Balita     — belum sekolah (hanya didata)
--   Caberawit  — PAUD/TK s.d. SD (kategori PAUD/TK & SD tetap)
--   Pra-Remaja — SLTP            (dulu "Pra Remaja")
--   Remaja     — SLTA            (dulu Remaja kategori Pelajar)
--   Pra-Nikah  — lulus SLTA, kerja/kuliah (jenjang baru; dulu Remaja Mandiri + Remaja yang kuliah)
-- Kategori Remaja (Pelajar, Mandiri) dihapus. Target kurikulum, capaian, penyampaian materi,
-- dan sasaran agenda dipindah/disalin agar tidak ada data yang hilang.

-- 1. Nama & jenjang baru --------------------------------------------------------------------
UPDATE jenjang SET name = 'Pra-Remaja' WHERE name = 'Pra Remaja';--> statement-breakpoint
INSERT INTO jenjang (name, sort_order, ikut_kegiatan) VALUES ('Pra-Nikah', 4, true)
ON CONFLICT (name) DO NOTHING;--> statement-breakpoint

-- Pemicu validasi diganti sementara: kategori Remaja dikosongkan sebelum barisnya dihapus, dan
-- pemindahan data migrasi tidak boleh menimpa pencatat (updated_by/recorded_by) dengan NULL.
ALTER TABLE generus DISABLE TRIGGER generus_before_write;--> statement-breakpoint
ALTER TABLE achievements DISABLE TRIGGER achievements_before_write;--> statement-breakpoint
ALTER TABLE target_deliveries DISABLE TRIGGER target_deliveries_before_write;--> statement-breakpoint
ALTER TABLE period_targets DISABLE TRIGGER period_targets_before_write;--> statement-breakpoint

-- 2. Generus --------------------------------------------------------------------------------
-- Remaja Mandiri, dan Remaja Pelajar yang sekolahnya tercatat kuliah/sudah lulus → Pra-Nikah.
UPDATE generus g
SET jenjang_id = (SELECT id FROM jenjang WHERE name = 'Pra-Nikah'), kategori_id = NULL
FROM jenjang j, jenjang_kategori k
WHERE j.id = g.jenjang_id AND j.name = 'Remaja' AND k.id = g.kategori_id
  AND (k.name = 'Mandiri'
       OR g.school ~* '(kuliah|univ|institut|politeknik|poltek|sekolah tinggi|akademi|semester|lulus|kerja|\m(stie|stai|stikes|stmik|stt|stain|iain|uin|akper|akbid|s1|s2|d1|d2|d3|d4)\M)');--> statement-breakpoint
UPDATE generus g SET kategori_id = NULL
FROM jenjang j WHERE j.id = g.jenjang_id AND j.name = 'Remaja' AND g.kategori_id IS NOT NULL;--> statement-breakpoint

-- 3. Target kurikulum -----------------------------------------------------------------------
-- a. Target Remaja untuk semua kategori dulu berlaku juga bagi yang kini Pra-Nikah: salin.
CREATE TEMP TABLE target_copy AS
SELECT t.id AS old_id, gen_random_uuid() AS new_id
FROM period_targets t
WHERE t.jenjang_id = (SELECT id FROM jenjang WHERE name = 'Remaja') AND t.kategori_id IS NULL;--> statement-breakpoint
INSERT INTO period_targets (id, period_id, jenjang_id, kategori_id, gender, sort_order, aspek, mapel, materi_id, kitab_id, range_from, range_to, note, strategy, optional, created_at, updated_at)
SELECT c.new_id, t.period_id, (SELECT id FROM jenjang WHERE name = 'Pra-Nikah'), NULL, t.gender, t.sort_order, t.aspek, t.mapel,
       t.materi_id, t.kitab_id, t.range_from, t.range_to, t.note, t.strategy, t.optional, t.created_at, t.updated_at
FROM target_copy c JOIN period_targets t ON t.id = c.old_id;--> statement-breakpoint
-- Capaian generus yang pindah ke Pra-Nikah ikut ke salinan target.
UPDATE achievements a SET target_id = c.new_id
FROM target_copy c, generus g
WHERE a.target_id = c.old_id AND g.id = a.generus_id
  AND g.jenjang_id = (SELECT id FROM jenjang WHERE name = 'Pra-Nikah');--> statement-breakpoint
-- Materi yang sudah disampaikan ke kelompok berlaku untuk kedua jenjang.
INSERT INTO target_deliveries (target_id, kelompok_id, unit_path, delivered_on, note, recorded_by, created_at, updated_at)
SELECT c.new_id, d.kelompok_id, d.unit_path, d.delivered_on, d.note, d.recorded_by, d.created_at, d.updated_at
FROM target_copy c JOIN target_deliveries d ON d.target_id = c.old_id;--> statement-breakpoint
DROP TABLE target_copy;--> statement-breakpoint

-- b. Target khusus Remaja Mandiri → target Pra-Nikah.
UPDATE period_targets t
SET jenjang_id = (SELECT id FROM jenjang WHERE name = 'Pra-Nikah'), kategori_id = NULL
FROM jenjang_kategori k
WHERE k.id = t.kategori_id AND k.name = 'Mandiri'
  AND k.jenjang_id = (SELECT id FROM jenjang WHERE name = 'Remaja');--> statement-breakpoint
-- c. Target khusus Remaja Pelajar → target Remaja.
UPDATE period_targets t SET kategori_id = NULL
WHERE t.jenjang_id = (SELECT id FROM jenjang WHERE name = 'Remaja') AND t.kategori_id IS NOT NULL;--> statement-breakpoint
-- 4. Sasaran agenda -------------------------------------------------------------------------
-- Agenda yang menyasar Remaja Mandiri (atau semua Remaja) kini juga menyasar Pra-Nikah;
-- agenda khusus Remaja Mandiri tidak lagi menyasar Remaja.
WITH ids AS (
  SELECT (SELECT id FROM jenjang WHERE name = 'Remaja') AS remaja,
         (SELECT id FROM jenjang WHERE name = 'Pra-Nikah') AS pranikah,
         (SELECT k.id FROM jenjang_kategori k JOIN jenjang j ON j.id = k.jenjang_id WHERE j.name = 'Remaja' AND k.name = 'Pelajar') AS pelajar,
         (SELECT k.id FROM jenjang_kategori k JOIN jenjang j ON j.id = k.jenjang_id WHERE j.name = 'Remaja' AND k.name = 'Mandiri') AS mandiri
)
UPDATE agendas a SET target_jenjang_ids = (
  SELECT ARRAY(
    SELECT x FROM unnest(a.target_jenjang_ids) x
    WHERE NOT (x = ids.remaja AND ids.mandiri = ANY (a.target_kategori_ids) AND NOT ids.pelajar = ANY (a.target_kategori_ids))
    UNION
    SELECT ids.pranikah
    WHERE ids.remaja = ANY (a.target_jenjang_ids)
      AND (ids.mandiri = ANY (a.target_kategori_ids) OR NOT ids.pelajar = ANY (a.target_kategori_ids))
  ))
FROM ids
WHERE ids.remaja = ANY (a.target_jenjang_ids);--> statement-breakpoint
UPDATE agendas a SET target_kategori_ids = ARRAY(
  SELECT x FROM unnest(a.target_kategori_ids) x
  WHERE x NOT IN (SELECT k.id FROM jenjang_kategori k JOIN jenjang j ON j.id = k.jenjang_id WHERE j.name = 'Remaja'))
WHERE EXISTS (
  SELECT 1 FROM jenjang_kategori k JOIN jenjang j ON j.id = k.jenjang_id
  WHERE j.name = 'Remaja' AND k.id = ANY (a.target_kategori_ids));--> statement-breakpoint

-- 5. Hapus kategori Remaja & pulihkan pemicu -----------------------------------------------
DELETE FROM jenjang_kategori k USING jenjang j WHERE j.id = k.jenjang_id AND j.name = 'Remaja';--> statement-breakpoint
ALTER TABLE generus ENABLE TRIGGER generus_before_write;--> statement-breakpoint
ALTER TABLE achievements ENABLE TRIGGER achievements_before_write;--> statement-breakpoint
ALTER TABLE target_deliveries ENABLE TRIGGER target_deliveries_before_write;--> statement-breakpoint
ALTER TABLE period_targets ENABLE TRIGGER period_targets_before_write;
