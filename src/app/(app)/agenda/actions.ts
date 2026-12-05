"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { formUuid, formValues } from "@/lib/form";
import { agendaScanners, agendas, attendance, units } from "@/db/schema";
import { withRls } from "@/db/rls";
import { first, mutate, once, requestKey } from "@/lib/action";
import { segmentsToTarget } from "@/lib/agenda-target";
import { getCurrentUser, requireGenerusWriter } from "@/lib/auth";
import { dbErrorMessage } from "@/lib/db-error";
import { formatWait, limits } from "@/lib/rate-limit";
import { listJenjang } from "@/lib/generus";
import { zonedToUtc } from "@/lib/time";

export interface AgendaFormState {
  error?: string;
  ok?: string;
  values?: Record<string, string | string[]>;
}

const MAX_REPEAT_WEEKS = 26;
const HOUR = 3600_000;
const DAY = 24 * HOUR;

const time = z.string().regex(/^\d{2}:\d{2}$/, "Jam tidak valid");

const agendaSchema = z
  .object({
    unitId: z.string().uuid("Pilih penyelenggara"),
    title: z.string().trim().min(3, "Judul minimal 3 huruf").max(120),
    location: z
      .string()
      .trim()
      .max(160)
      .optional()
      .transform((v) => v || null),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid"),
    startTime: time,
    endTime: time,
    lateMinutes: z.coerce.number().int().min(0).max(240),
    delegateDays: z.coerce.number().int().min(0).max(14),
    gender: z.enum(["", "L", "P"]).transform((v) => (v === "" ? null : v)),
    segments: z.array(z.string()).default([]),
  })
  .refine((v) => v.endTime > v.startTime, { message: "Jam selesai harus setelah jam mulai", path: ["endTime"] });

/** Hitung kolom waktu & sasaran dari isian form. */
async function buildAgenda(me: Awaited<ReturnType<typeof getCurrentUser>>, v: z.infer<typeof agendaSchema>) {
  const startsAt = zonedToUtc(v.date, v.startTime);
  const endsAt = zonedToUtc(v.date, v.endTime);
  const target = segmentsToTarget(v.segments, await listJenjang(me.claims, { kegiatan: true }));
  return {
    unitId: v.unitId,
    title: v.title,
    location: v.location,
    startsAt,
    endsAt,
    lateAfter: new Date(Math.min(startsAt.getTime() + v.lateMinutes * 60_000, endsAt.getTime())),
    delegateUntil: new Date(endsAt.getTime() + v.delegateDays * DAY),
    targetJenjangIds: target.jenjangIds,
    targetKategoriIds: target.kategoriIds,
    targetGender: v.gender,
  };
}

const shift = <T extends { startsAt: Date; endsAt: Date; lateAfter: Date; delegateUntil: Date }>(a: T, ms: number): T => ({
  ...a,
  startsAt: new Date(a.startsAt.getTime() + ms),
  endsAt: new Date(a.endsAt.getTime() + ms),
  lateAfter: new Date(a.lateAfter.getTime() + ms),
  delegateUntil: new Date(a.delegateUntil.getTime() + ms),
});

export async function createAgenda(_prev: AgendaFormState, fd: FormData): Promise<AgendaFormState> {
  const me = await requireGenerusWriter();
  const values = formValues(fd, ["segments"]);
  const parsed = agendaSchema
    .and(z.object({ repeatWeeks: z.coerce.number().int().min(1).max(MAX_REPEAT_WEEKS) }))
    .safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };

  const base = await buildAgenda(me, parsed.data);
  const weeks = parsed.data.repeatWeeks;
  const recurrenceId = weeks > 1 ? crypto.randomUUID() : null;
  // Kiriman ulang otomatis (sinyal putus) memakai hasil pertama, tidak membuat agenda dobel.
  const res = await mutate(me.claims, (tx) =>
    once(tx, requestKey(fd), "agenda.create", async () =>
      first(
        await tx
          .insert(agendas)
          .values(Array.from({ length: weeks }, (_, i) => ({ ...shift(base, i * 7 * DAY), recurrenceId })))
          .returning({ id: agendas.id }),
      ),
    ),
  );
  if (!res.ok) return { error: res.error, values };
  revalidatePath("/agenda");
  redirect(`/agenda/${res.data.id}?pesan=${weeks > 1 ? `dibuat-${weeks}` : "dibuat"}`);
}

export async function updateAgenda(_prev: AgendaFormState, fd: FormData): Promise<AgendaFormState> {
  const me = await requireGenerusWriter();
  const values = formValues(fd, ["segments"]);
  const parsed = agendaSchema.and(z.object({ id: z.string().uuid() })).safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const data = await buildAgenda(me, parsed.data);
  const res = await mutate(me.claims, async (tx) =>
    first(
      await tx.update(agendas).set(data).where(eq(agendas.id, parsed.data.id)).returning({ id: agendas.id }),
      "Anda tidak punya akses untuk mengubah agenda ini.",
    ),
  );
  if (!res.ok) return { error: res.error, values };
  revalidatePath(`/agenda/${parsed.data.id}`);
  revalidatePath("/agenda");
  redirect(`/agenda/${parsed.data.id}?pesan=diubah`);
}

export async function cancelAgenda(_prev: AgendaFormState, fd: FormData): Promise<AgendaFormState> {
  const me = await requireGenerusWriter();
  const id = formUuid(fd, "id");
  if (!id) return { error: "Agenda tidak valid." };
  const scope = fd.get("scope") === "series" ? "series" : "single";
  const res = await mutate(me.claims, async (tx) => {
    const a = first(await tx.select().from(agendas).where(eq(agendas.id, id)), "Agenda tidak ditemukan.");
    const where =
      scope === "series" && a.recurrenceId
        ? and(eq(agendas.recurrenceId, a.recurrenceId), gte(agendas.startsAt, a.startsAt), isNull(agendas.lockedAt))
        : eq(agendas.id, id);
    await tx.update(agendas).set({ cancelledAt: new Date() }).where(and(where, isNull(agendas.cancelledAt)));
  });
  if (!res.ok) return { error: res.error };
  revalidatePath("/agenda");
  revalidatePath(`/agenda/${id}`);
  return { ok: scope === "series" ? "Agenda ini dan pekan-pekan berikutnya dibatalkan." : "Agenda dibatalkan." };
}

const STATUS = ["hadir", "terlambat", "izin", "sakit", "alpa"] as const;
type Status = (typeof STATUS)[number];

const attendanceSchema = z.object({
  agendaId: z.string().uuid(),
  entries: z
    .array(
      z
        .object({
          generusId: z.string().uuid(),
          status: z.enum(STATUS),
          // set = checklist (menimpa), scan/search = pemindai (scan pertama menang).
          mode: z.enum(["set", "scan", "search"]).default("set"),
          // Khusus set: status server yang dilihat perangkat (lihat OutboxItem.base).
          base: z.enum(STATUS).nullable().optional(),
        })
        .refine((e) => e.mode === "set" || e.status === "hadir" || e.status === "terlambat", {
          message: "Pemindai hanya mencatat hadir atau terlambat",
        }),
    )
    .min(1, "Belum ada perubahan untuk disimpan")
    .max(2000),
});

export interface SaveAttendanceResult {
  error?: string;
  saved?: number;
  /** generusId yang ditolak (di luar akses / agenda terkunci). Sisanya tetap tersimpan. */
  rejected?: string[];
  rejectedReason?: string;
  /** Checklist yang tidak disimpan karena status di server sudah diubah orang lain. */
  conflicts?: { generusId: string; status: Status | null }[];
}

const uuidArray = (ids: string[]) => sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;

/**
 * Simpan beberapa presensi sekaligus (checklist & pemindai, lewat antrian offline).
 * Idempoten: kirim ulang batch yang sama menghasilkan data yang sama.
 * Hak tulis dicek per baris dalam SATU query, sehingga satu baris yang ditolak
 * tidak menggagalkan seluruh batch. Checklist yang membawa `base` hanya menimpa
 * bila status di server masih sama dengan yang dilihat perangkat (optimistic lock).
 */
export async function saveAttendance(input: z.input<typeof attendanceSchema>): Promise<SaveAttendanceResult> {
  const me = await getCurrentUser({ allowPasswordChange: true });
  const parsed = attendanceSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { agendaId } = parsed.data;
  // Satu generus satu entri (entri terakhir menang) agar upsert tidak bentrok di batch yang sama.
  const entries = [...new Map(parsed.data.entries.map((e) => [e.generusId, e])).values()];
  let rejected: string[] = [];
  let conflicts: { generusId: string; status: Status | null }[] = [];
  try {
    await withRls(me.claims, async (tx) => {
      const checks = await tx.execute<{ id: string; write: boolean; set: boolean }>(sql`
        SELECT x.id::text AS id,
               app.can_write_attendance(${agendaId}::uuid, x.id) AS write,
               app.can_set_attendance(${agendaId}::uuid, x.id) AS set
        FROM unnest(${uuidArray(entries.map((e) => e.generusId))}) AS x(id)`);
      const can = new Map(checks.map((r) => [r.id, r]));
      // Checklist (set) hanya untuk pengelola agenda & admin delegasi; pemindai cukup hak tulis.
      const ok = entries.filter((e) => (e.mode === "set" ? can.get(e.generusId)?.set : can.get(e.generusId)?.write));
      const okIds = new Set(ok.map((e) => e.generusId));
      rejected = entries.filter((e) => !okIds.has(e.generusId)).map((e) => e.generusId);
      const sets = ok.filter((e) => e.mode === "set");
      const scans = ok.filter((e) => e.mode !== "set");

      if (sets.length) {
        const [{ manage }] = await tx
          .select({ manage: sql<boolean>`app.can_manage_agenda(${agendas.id})` })
          .from(agendas)
          .where(eq(agendas.id, agendaId));
        const method = manage ? "manual" : "delegasi";
        const plain = sets.filter((e) => e.base === undefined);
        const guarded = sets.filter((e) => e.base !== undefined);
        if (plain.length) {
          // Antrian lama tanpa base: menimpa seperti sebelumnya.
          await tx
            .insert(attendance)
            .values(plain.map((e) => ({ agendaId, generusId: e.generusId, status: e.status, method: method as "manual" | "delegasi" })))
            .onConflictDoUpdate({
              target: [attendance.agendaId, attendance.generusId],
              set: { status: sql`excluded.status`, method: sql`excluded.method` },
            });
        }
        if (guarded.length) {
          const values = sql.join(
            guarded.map((e) => sql`(${e.generusId}::uuid, ${e.status}::attendance_status, ${e.base ?? null}::attendance_status)`),
            sql`, `,
          );
          // Timpa hanya bila belum diubah orang lain: status = base, sudah sama, atau alpa otomatis.
          const updated = await tx.execute<{ id: string }>(sql`
            UPDATE attendance t SET status = v.status, method = ${method}::attendance_method
            FROM (VALUES ${values}) AS v(generus_id, status, base)
            WHERE t.agenda_id = ${agendaId}::uuid AND t.generus_id = v.generus_id
              AND (t.status IS NOT DISTINCT FROM v.base OR t.status = v.status OR t.method = 'otomatis')
            RETURNING t.generus_id::text AS id`);
          const inserted = await tx.execute<{ id: string }>(sql`
            INSERT INTO attendance (agenda_id, generus_id, status, method)
            SELECT ${agendaId}::uuid, v.generus_id, v.status, ${method}::attendance_method
            FROM (VALUES ${values}) AS v(generus_id, status, base)
            WHERE v.base IS NULL
            ON CONFLICT (agenda_id, generus_id) DO NOTHING
            RETURNING generus_id::text AS id`);
          const done = new Set([...updated, ...inserted].map((r) => r.id));
          const lost = guarded.filter((e) => !done.has(e.generusId)).map((e) => e.generusId);
          if (lost.length) {
            const now = await tx.execute<{ id: string; status: Status }>(sql`
              SELECT generus_id::text AS id, status FROM attendance
              WHERE agenda_id = ${agendaId}::uuid AND generus_id = ANY(${uuidArray(lost)})`);
            const cur = new Map(now.map((r) => [r.id, r.status]));
            conflicts = lost.map((id) => ({ generusId: id, status: cur.get(id) ?? null }));
          }
        }
      }
      if (scans.length) {
        // Beberapa petugas bisa memindai orang yang sama: catatan pertama dipertahankan.
        // Pengecualian: "alpa otomatis" (dari penguncian) boleh ditimpa hasil scan yang
        // baru tersinkron, agar scan offline sebelum terkunci tidak hilang diam-diam.
        await tx
          .insert(attendance)
          .values(scans.map((e) => ({ agendaId, generusId: e.generusId, status: e.status, method: e.mode === "scan" ? ("scan" as const) : ("search" as const) })))
          .onConflictDoUpdate({
            target: [attendance.agendaId, attendance.generusId],
            set: { status: sql`excluded.status`, method: sql`excluded.method` },
            setWhere: sql`${attendance.method} = 'otomatis'`,
          });
      }
    });
  } catch (err) {
    return { error: dbErrorMessage(err, "Gagal menyimpan presensi. Coba lagi beberapa saat lagi.") };
  }
  revalidatePath(`/agenda/${agendaId}`);
  return {
    saved: entries.length - rejected.length - conflicts.length,
    rejected,
    rejectedReason: rejected.length ? "Di luar akses Anda, agenda dibatalkan, atau batas waktu sudah lewat." : undefined,
    ...(conflicts.length && { conflicts }),
  };
}

export interface RosterDownload {
  error?: string;
  agenda?: {
    id: string;
    title: string;
    unitName: string;
    level: "daerah" | "desa" | "kelompok";
    startsAt: string;
    endsAt: string;
    lateAfter: string;
    lockedAt: string | null;
    cancelledAt: string | null;
  };
  rows?: { generusId: string; name: string; gender: "L" | "P"; kelompok: string; desa: string; tokenHash: string | null; status: string | null; recordedAt: string | null }[];
}

/** Daftar peserta untuk pemindai (disimpan di perangkat agar bisa dipakai offline). */
export async function downloadRoster(agendaId: string): Promise<RosterDownload> {
  const me = await getCurrentUser({ allowPasswordChange: true });
  if (!z.string().uuid().safeParse(agendaId).success) return { error: "Agenda tidak valid." };
  // Unduhan roster cukup berat (seluruh peserta); batasi per akun.
  const limit = await limits.roster.hit(me.id);
  if (!limit.allowed) return { error: `Terlalu sering mengunduh daftar peserta. Coba lagi dalam ${formatWait(limit.retryAfterSec)}.` };
  try {
    return await withRls(me.claims, async (tx) => {
      const [a] = await tx
        .select({
          id: agendas.id,
          title: agendas.title,
          unitName: units.name,
          level: units.level,
          startsAt: agendas.startsAt,
          endsAt: agendas.endsAt,
          lateAfter: agendas.lateAfter,
          lockedAt: agendas.lockedAt,
          cancelledAt: agendas.cancelledAt,
        })
        .from(agendas)
        .innerJoin(units, eq(units.id, agendas.unitId))
        .where(eq(agendas.id, agendaId));
      if (!a) return { error: "Agenda tidak ditemukan atau Anda tidak punya akses." };
      const rows = await tx.execute<{
        generus_id: string;
        name: string;
        gender: "L" | "P";
        kelompok: string;
        desa: string;
        token_hash: string | null;
        status: string | null;
        recorded_at: string | Date | null;
      }>(sql`SELECT * FROM app.agenda_roster(${agendaId})`);
      return {
        agenda: {
          ...a,
          startsAt: a.startsAt.toISOString(),
          endsAt: a.endsAt.toISOString(),
          lateAfter: a.lateAfter.toISOString(),
          lockedAt: a.lockedAt?.toISOString() ?? null,
          cancelledAt: a.cancelledAt?.toISOString() ?? null,
        },
        rows: rows.map((r) => ({
          generusId: r.generus_id,
          name: r.name,
          gender: r.gender,
          kelompok: r.kelompok,
          desa: r.desa,
          tokenHash: r.token_hash,
          status: r.status,
          recordedAt: r.recorded_at ? new Date(r.recorded_at).toISOString() : null,
        })),
      };
    });
  } catch (err) {
    return { error: dbErrorMessage(err, "Gagal mengunduh daftar peserta.") };
  }
}

export async function lockAgenda(_prev: AgendaFormState, fd: FormData): Promise<AgendaFormState> {
  const me = await requireGenerusWriter();
  const id = formUuid(fd, "id");
  if (!id) return { error: "Agenda tidak valid." };
  const res = await mutate(me.claims, (tx) => tx.execute(sql`SELECT app.lock_agenda(${id})`));
  if (!res.ok) return { error: res.error };
  revalidatePath(`/agenda/${id}`);
  return { ok: "Presensi dikunci. Peserta yang belum tercatat menjadi alpa." };
}

export async function addScanner(_prev: AgendaFormState, fd: FormData): Promise<AgendaFormState> {
  const me = await requireGenerusWriter();
  const parsed = z.object({ agendaId: z.string().uuid(), userId: z.string().uuid("Pilih akun") }).safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { agendaId, userId } = parsed.data;
  const res = await mutate(
    me.claims,
    async (tx) => {
      const a = first(
        await tx.select({ delegateUntil: agendas.delegateUntil }).from(agendas).where(eq(agendas.id, agendaId)),
        "Agenda tidak ditemukan.",
      );
      // Akses berlaku sampai batas pelengkapan presensi agenda.
      await tx
        .insert(agendaScanners)
        .values({ agendaId, userId, expiresAt: a.delegateUntil, grantedBy: me.id })
        .onConflictDoUpdate({ target: [agendaScanners.agendaId, agendaScanners.userId], set: { expiresAt: a.delegateUntil } });
    },
    "Gagal menambah petugas. Hanya pengelola agenda yang bisa menambah petugas.",
  );
  if (!res.ok) return { error: res.error };
  revalidatePath(`/agenda/${agendaId}`);
  return { ok: "Petugas scan ditambahkan." };
}

export async function removeScanner(_prev: AgendaFormState, fd: FormData): Promise<AgendaFormState> {
  const me = await requireGenerusWriter();
  const agendaId = formUuid(fd, "agendaId");
  const userId = formUuid(fd, "userId");
  if (!agendaId || !userId) return { error: "Petugas tidak valid." };
  const res = await mutate(me.claims, async (tx) =>
    first(
      await tx
        .delete(agendaScanners)
        .where(and(eq(agendaScanners.agendaId, agendaId), eq(agendaScanners.userId, userId)))
        .returning({ id: agendaScanners.userId }),
      "Petugas sudah dihapus atau Anda tidak punya akses.",
    ),
  );
  if (!res.ok) return { error: res.error };
  revalidatePath(`/agenda/${agendaId}`);
  return { ok: "Petugas dihapus." };
}
