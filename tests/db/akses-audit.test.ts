import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb, createUnit, createUser, grantRole } from "./harness";

// drizzle/0023_keamanan.sql & 0024_akses_presensi.sql: RPC mobile dihapus, tabel rate_limits
// tertutup, RLS idempotency_keys, app.can_write_attendance setelah kunci manual, app.can_set_attendance.

let db: PGlite;
const u = {} as Record<"superA" | "adminDesaA" | "adminKelA1" | "petugas", string>;
const unit = {} as Record<"daerahA" | "desaA" | "kelA1" | "kelA2" | "desaB", string>;
const g = {} as Record<"a1" | "a2", string>;
let open: string;
let locked: string;

const one = async <T>(p: Promise<{ rows: T[] }>) => (await p).rows[0];

async function addAgenda(endsAgo: boolean) {
  const ends = endsAgo ? "now() - interval '1 hour'" : "now() + interval '1 hour'";
  return (
    await db.query<{ id: string }>(
      `INSERT INTO agendas (unit_id, title, starts_at, ends_at, late_after, delegate_until)
       VALUES ($1, 'Pengajian', now() - interval '2 hour', ${ends}, now() - interval '2 hour', now() + interval '2 day') RETURNING id`,
      [unit.desaA],
    )
  ).rows[0].id;
}

beforeAll(async () => {
  db = await createTestDb();
  unit.daerahA = await createUnit(db, "daerah", "Daerah A", null);
  unit.desaA = await createUnit(db, "desa", "Desa A", unit.daerahA);
  unit.kelA1 = await createUnit(db, "kelompok", "A1", unit.desaA);
  unit.kelA2 = await createUnit(db, "kelompok", "A2", unit.desaA);
  const daerahB = await createUnit(db, "daerah", "Daerah B", null);
  unit.desaB = await createUnit(db, "desa", "Desa B", daerahB);
  for (const k of ["superA", "adminDesaA", "adminKelA1", "petugas"] as const) u[k] = await createUser(db, `au-${k}`);
  await grantRole(db, u.superA, unit.daerahA, "superadmin");
  await grantRole(db, u.adminDesaA, unit.desaA, "admin");
  await grantRole(db, u.adminKelA1, unit.kelA1, "admin");
  const pra = (await db.query<{ id: string }>(`SELECT id FROM jenjang WHERE name = 'Pra Remaja'`)).rows[0].id;
  for (const [k, kel] of [["a1", unit.kelA1], ["a2", unit.kelA2]] as const) {
    g[k] = (
      await db.query<{ id: string }>(
        `INSERT INTO generus (kelompok_id, name, gender, birth_date, jenjang_id) VALUES ($1, $2, 'L', '2011-01-01', $3) RETURNING id`,
        [kel, k, pra],
      )
    ).rows[0].id;
  }
  open = await addAgenda(false);
  locked = await addAgenda(true);
  for (const a of [open, locked]) {
    await db.query(`INSERT INTO agenda_scanners (agenda_id, user_id, expires_at) VALUES ($1, $2, now() + interval '1 day')`, [a, u.petugas]);
  }
});

describe("permukaan API", () => {
  it("RPC aplikasi Android (public.mobile_*) sudah tidak ada", async () => {
    const r = await db.query(`SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND proname LIKE 'mobile\_%'`);
    expect(r.rows).toEqual([]);
  });

  it("rate_limits tertutup untuk pengguna; housekeeping hanya pemilik", async () => {
    await expect(asUser(db, u.superA, () => db.query(`SELECT * FROM rate_limits`))).rejects.toThrow(/permission denied/);
    await expect(asUser(db, u.superA, () => db.query(`SELECT app.housekeeping()`))).rejects.toThrow(/permission denied/);
    await db.query(`INSERT INTO rate_limits (bucket, key, hits, window_start) VALUES ('x', 'lama', 1, now() - interval '2 day')`);
    await db.query(`SELECT app.housekeeping()`);
    expect((await db.query(`SELECT 1 FROM rate_limits WHERE key = 'lama'`)).rows).toHaveLength(0);
  });
});

describe("idempotency_keys", () => {
  const key = "11111111-1111-4111-8111-111111111111";
  it("hanya pemilik yang bisa membaca/menulis kuncinya", async () => {
    await asUser(db, u.adminDesaA, () =>
      db.query(`INSERT INTO idempotency_keys (key, user_id, scope) VALUES ($1, auth.uid(), 'agenda.create')`, [key]),
    );
    const mine = await asUser(db, u.adminDesaA, () => db.query(`SELECT key FROM idempotency_keys`));
    const other = await asUser(db, u.adminKelA1, () => db.query(`SELECT key FROM idempotency_keys`));
    expect(mine.rows).toHaveLength(1);
    expect(other.rows).toHaveLength(0);
    await expect(
      asUser(db, u.adminKelA1, () =>
        db.query(`INSERT INTO idempotency_keys (key, user_id, scope) VALUES (gen_random_uuid(), $1, 'x')`, [u.adminDesaA]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("kunci yang sama milik orang lain tidak bisa direbut (ON CONFLICT tidak mengembalikan baris)", async () => {
    const r = await asUser(db, u.adminKelA1, () =>
      db.query(`INSERT INTO idempotency_keys (key, user_id, scope) VALUES ($1, auth.uid(), 'x') ON CONFLICT (key) DO NOTHING RETURNING key`, [key]),
    );
    expect(r.rows).toHaveLength(0);
  });
});

const canWrite = (who: string, agenda: string, generus: string) =>
  asUser(db, who, async () => (await one(db.query<{ v: boolean }>(`SELECT app.can_write_attendance($1, $2) AS v`, [agenda, generus]))).v);
const canSet = (who: string, agenda: string, generus: string) =>
  asUser(db, who, async () => (await one(db.query<{ v: boolean }>(`SELECT app.can_set_attendance($1, $2) AS v`, [agenda, generus]))).v);

describe("presensi", () => {
  it("checklist (set) hanya untuk pengelola & admin delegasi; petugas scan murni tidak", async () => {
    expect(await canSet(u.adminDesaA, open, g.a2)).toBe(true);
    expect(await canSet(u.adminKelA1, open, g.a1)).toBe(true);
    expect(await canSet(u.adminKelA1, open, g.a2)).toBe(false);
    expect(await canWrite(u.petugas, open, g.a2)).toBe(true);
    expect(await canSet(u.petugas, open, g.a2)).toBe(false);
  });

  it("petugas scan murni: scan ganda (bentrok) tidak menggagalkan batch", async () => {
    await db.query(`INSERT INTO attendance (agenda_id, generus_id, status, method) VALUES ($1, $2, 'hadir', 'manual')`, [open, g.a1]);
    const r = await asUser(db, u.petugas, () =>
      db.query(
        `INSERT INTO attendance (agenda_id, generus_id, status, method) VALUES ($1, $2, 'terlambat', 'scan')
         ON CONFLICT (agenda_id, generus_id) DO UPDATE SET status = excluded.status, method = excluded.method
         WHERE attendance.method = 'otomatis'`,
        [open, g.a1],
      ),
    );
    expect(r.affectedRows).toBe(0);
    const row = await one(db.query<{ status: string }>(`SELECT status FROM attendance WHERE agenda_id = $1 AND generus_id = $2`, [open, g.a1]));
    expect(row.status).toBe("hadir");
  });

  it("setelah kunci manual: scan offline yang telat tersinkron hanya menimpa alpa otomatis", async () => {
    await asUser(db, u.petugas, () =>
      db.query(`INSERT INTO attendance (agenda_id, generus_id, status, method) VALUES ($1, $2, 'izin', 'scan')`, [locked, g.a1]),
    );
    await db.query(`SELECT app.lock_agenda_internal($1)`, [locked]);
    expect(await canWrite(u.petugas, locked, g.a2)).toBe(true); // alpa otomatis
    expect(await canWrite(u.petugas, locked, g.a1)).toBe(false); // sudah tercatat petugas
    expect(await canWrite(u.adminKelA1, locked, g.a1)).toBe(false);
    expect(await canWrite(u.adminDesaA, locked, g.a1)).toBe(true); // pengelola tetap bisa

    const r = await asUser(db, u.petugas, () =>
      db.query(
        `INSERT INTO attendance (agenda_id, generus_id, status, method) VALUES ($1, $2, 'hadir', 'scan')
         ON CONFLICT (agenda_id, generus_id) DO UPDATE SET status = excluded.status, method = excluded.method
         WHERE attendance.method = 'otomatis'`,
        [locked, g.a2],
      ),
    );
    expect(r.affectedRows).toBe(1);
    const row = await one(db.query<{ status: string; method: string }>(`SELECT status, method FROM attendance WHERE agenda_id = $1 AND generus_id = $2`, [locked, g.a2]));
    expect(row).toEqual({ status: "hadir", method: "scan" });
    // Setelah tidak lagi otomatis, petugas tidak bisa mengubahnya lagi.
    expect(await canWrite(u.petugas, locked, g.a2)).toBe(false);
  });
});
