import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asUser, createTestDb, createUnit, createUser, grantRole, migrationFiles } from "./harness";

// Jenjang Balita (hanya didata) & Caberawit (PAUD/TK, SD) — migrasi 0021/0022;
// Pra-Remaja (SLTP), Remaja (SLTA), Pra-Nikah (lulus SLTA) — migrasi 0026; tanpa kategori — 0027.

let db: PGlite;
const unit = {} as Record<"daerah" | "desa" | "kel", string>;
const j = {} as Record<"balita" | "caberawit" | "pra" | "remaja" | "pranikah", string>;
let admin: string;

async function addGenerus(name: string, jenjangId: string, kategoriId: string | null) {
  const r = await db.query<{ id: string }>(
    `INSERT INTO generus (kelompok_id, name, gender, birth_date, jenjang_id, kategori_id) VALUES ($1, $2, 'L', '2020-01-01', $3, $4) RETURNING id`,
    [unit.kel, name, jenjangId, kategoriId],
  );
  return r.rows[0].id;
}

async function addAgenda(jenjangIds: string[] = [], kategoriIds: string[] = []) {
  const r = await db.query<{ id: string }>(
    `INSERT INTO agendas (unit_id, title, starts_at, ends_at, late_after, delegate_until, target_jenjang_ids, target_kategori_ids)
     VALUES ($1, 'Pengajian', now(), now() + interval '2 hour', now(), now() + interval '2 day', $2::uuid[], $3::uuid[]) RETURNING id`,
    [unit.desa, jenjangIds, kategoriIds],
  );
  return r.rows[0].id;
}

const targets = async (agendaId: string) =>
  (await db.query<{ name: string }>(`SELECT g.name FROM agendas a JOIN generus g ON app.agenda_is_target(a, g) WHERE a.id = $1 ORDER BY g.name`, [agendaId])).rows.map(
    (r) => r.name,
  );

beforeAll(async () => {
  db = await createTestDb();
  unit.daerah = await createUnit(db, "daerah", "D", null);
  unit.desa = await createUnit(db, "desa", "Desa", unit.daerah);
  unit.kel = await createUnit(db, "kelompok", "Kel", unit.desa);
  admin = await createUser(db, "adm-jenjang");
  await grantRole(db, admin, unit.desa, "admin");
  const rows = (await db.query<{ jn: string; jid: string; kn: string | null; kid: string | null }>(
    `SELECT j.name jn, j.id jid, k.name kn, k.id kid FROM jenjang j LEFT JOIN jenjang_kategori k ON k.jenjang_id = j.id`,
  )).rows;
  const jid = (n: string) => rows.find((r) => r.jn === n)!.jid;
  Object.assign(j, {
    balita: jid("Balita"),
    caberawit: jid("Caberawit"),
    pra: jid("Pra-Remaja"),
    remaja: jid("Remaja"),
    pranikah: jid("Pra-Nikah"),
  });
  await addGenerus("balita", j.balita, null);
  await addGenerus("caberawit", j.caberawit, null);
  await addGenerus("pra", j.pra, null);
  await addGenerus("remaja", j.remaja, null);
  await addGenerus("pranikah", j.pranikah, null);
});

describe("jenjang Balita & Caberawit", () => {
  it("urutan jenjang: Balita, Caberawit, Pra-Remaja, Remaja, Pra-Nikah; hanya Balita yang tidak ikut kegiatan", async () => {
    const r = await db.query<{ name: string; ikut_kegiatan: boolean }>(`SELECT name, ikut_kegiatan FROM jenjang ORDER BY sort_order`);
    expect(r.rows).toEqual([
      { name: "Balita", ikut_kegiatan: false },
      { name: "Caberawit", ikut_kegiatan: true },
      { name: "Pra-Remaja", ikut_kegiatan: true },
      { name: "Remaja", ikut_kegiatan: true },
      { name: "Pra-Nikah", ikut_kegiatan: true },
    ]);
  });

  it("tidak ada sub-kategori: jenjang saja sudah cukup", async () => {
    expect((await db.query(`SELECT 1 FROM jenjang_kategori`)).rows).toEqual([]);
  });

  it("agenda 'semua jenjang' memuat Caberawit s.d. Pra-Nikah, tidak pernah Balita", async () => {
    expect(await targets(await addAgenda())).toEqual(["caberawit", "pra", "pranikah", "remaja"]);
  });

  it("Balita tetap bukan sasaran walau jenjangnya dipilih langsung", async () => {
    expect(await targets(await addAgenda([j.balita, j.caberawit]))).toEqual(["caberawit"]);
  });

  it("agenda khusus Caberawit", async () => {
    expect(await targets(await addAgenda([j.caberawit]))).toEqual(["caberawit"]);
  });

  it("presensi untuk Balita ditolak", async () => {
    const a = await addAgenda();
    const balita = (await db.query<{ id: string }>(`SELECT id FROM generus WHERE name = 'balita'`)).rows[0].id;
    await expect(
      asUser(db, admin, () => db.query(`INSERT INTO attendance (agenda_id, generus_id, status) VALUES ($1, $2, 'hadir')`, [a, balita])),
    ).rejects.toThrow(/row-level security/);
  });

  it("admin bisa mendata Balita sebagai generus", async () => {
    await expect(
      asUser(db, admin, () =>
        db.query(`INSERT INTO generus (kelompok_id, name, gender, birth_date, jenjang_id) VALUES ($1, 'bayi', 'P', '2025-05-01', $2)`, [unit.kel, j.balita]),
      ),
    ).resolves.toBeTruthy();
  });
});

describe("migrasi 0022 pada agenda yang sudah ada", () => {
  it("agenda terbuka 'semua jenjang' ditetapkan ke Pra Remaja & Remaja; yang terkunci/dibatalkan tidak diubah", async () => {
    const old = await createTestDb({ before: "0022_caberawit_balita" });
    const d = (await old.query<{ id: string }>(`INSERT INTO units (level, name) VALUES ('daerah', 'X') RETURNING id`)).rows[0].id;
    const mk = async (col: "locked_at" | "cancelled_at" | null) =>
      (await old.query<{ id: string }>(
        `INSERT INTO agendas (unit_id, title, starts_at, ends_at, late_after, delegate_until, locked_at, cancelled_at)
         VALUES ($1, 'A', now() - interval '3 hour', now() - interval '2 hour', now() - interval '3 hour', now() + interval '1 day', $2, $3)
         RETURNING id`,
        [d, col === "locked_at" ? new Date() : null, col === "cancelled_at" ? new Date() : null],
      )).rows[0].id;
    const open = await mk(null);
    const locked = await mk("locked_at");
    const cancelled = await mk("cancelled_at");
    const file = migrationFiles().find((f) => f.includes("0022_caberawit_balita"))!;
    await old.exec(readFileSync(file, "utf8"));
    const names = async (id: string) =>
      (await old.query<{ name: string }>(`SELECT j.name FROM agendas a JOIN jenjang j ON j.id = ANY (a.target_jenjang_ids) WHERE a.id = $1 ORDER BY j.sort_order`, [id])).rows.map((r) => r.name);
    expect(await names(open)).toEqual(["Pra Remaja", "Remaja"]);
    expect(await names(locked)).toEqual([]);
    expect(await names(cancelled)).toEqual([]);
    await old.close();
  }, 120_000); // membangun database kedua dari awal: lambat saat semua tes berjalan bersamaan
});

describe("migrasi 0026: Remaja Pelajar/Mandiri → Remaja & Pra-Nikah", () => {
  it("memindah generus, target, capaian, penyampaian materi, dan sasaran agenda", async () => {
    const old = await createTestDb({ before: "0026_jenjang_pra_nikah" });
    const one = async <T>(sql: string, params: unknown[] = []) => (await old.query<T>(sql, params)).rows[0];
    const d = (await one<{ id: string }>(`INSERT INTO units (level, name) VALUES ('daerah', 'X') RETURNING id`)).id;
    const ds = (await one<{ id: string }>(`INSERT INTO units (level, name, parent_id) VALUES ('desa', 'Y', $1) RETURNING id`, [d])).id;
    const kel = (await one<{ id: string }>(`INSERT INTO units (level, name, parent_id) VALUES ('kelompok', 'Z', $1) RETURNING id`, [ds])).id;
    const jn = (n: string) => one<{ id: string }>(`SELECT id FROM jenjang WHERE name = $1`, [n]).then((r) => r.id);
    const kt = (n: string) => one<{ id: string }>(`SELECT id FROM jenjang_kategori WHERE name = $1`, [n]).then((r) => r.id);
    const [remaja, pra, pelajar, mandiri] = [await jn("Remaja"), await jn("Pra Remaja"), await kt("Pelajar"), await kt("Mandiri")];
    const gen = async (name: string, kategori: string | null, school: string | null, jenjang = remaja) =>
      (await one<{ id: string }>(
        `INSERT INTO generus (kelompok_id, name, gender, birth_date, jenjang_id, kategori_id, school) VALUES ($1, $2, 'L', '2006-01-01', $3, $4, $5) RETURNING id`,
        [kel, name, jenjang, kategori, school],
      )).id;
    const sma = await gen("sma", pelajar, "SMAN 1 kelas 11");
    const kuliah = await gen("kuliah", pelajar, "Kuliah UNS semester 3");
    const kerja = await gen("kerja", mandiri, null);
    await gen("smp", null, "SMPN 1 kelas 8", pra);

    const period = (await one<{ id: string }>(
      `INSERT INTO curriculum_periods (name, semester, starts_on, ends_on, published_at) VALUES ('P', 'ganjil', '2026-07-01', '2026-12-31', now()) RETURNING id`,
    )).id;
    const materi = async (title: string, assessment: string) =>
      (await one<{ id: string }>(`INSERT INTO materi (aspek, mapel, title, assessment) VALUES ('alim', 'M', $1, $2) RETURNING id`, [title, assessment])).id;
    const target = async (materiId: string, kategori: string | null) =>
      (await one<{ id: string }>(
        `INSERT INTO period_targets (period_id, jenjang_id, kategori_id, aspek, mapel, materi_id) VALUES ($1, $2, $3, 'alim', 'M', $4) RETURNING id`,
        [period, remaja, kategori, materiId],
      )).id;
    const semua = await target(await materi("semua", "generus"), null);
    const khususMandiri = await target(await materi("mandiri", "generus"), mandiri);
    const kelompok = await target(await materi("kelompok", "kelompok"), null);
    for (const [t, g] of [[semua, sma], [semua, kerja], [semua, kuliah], [khususMandiri, kerja]]) {
      await old.query(`INSERT INTO achievements (target_id, generus_id, status) VALUES ($1, $2, 'tuntas')`, [t, g]);
    }
    await old.query(`INSERT INTO target_deliveries (target_id, kelompok_id, delivered_on) VALUES ($1, $2, '2026-08-01')`, [kelompok, kel]);

    const agenda = async (jenjang: string[], kategori: string[]) =>
      (await one<{ id: string }>(
        `INSERT INTO agendas (unit_id, title, starts_at, ends_at, late_after, delegate_until, target_jenjang_ids, target_kategori_ids)
         VALUES ($1, 'A', now(), now() + interval '2 hour', now(), now() + interval '2 day', $2::uuid[], $3::uuid[]) RETURNING id`,
        [d, jenjang, kategori],
      )).id;
    const aRemaja = await agenda([remaja], []);
    const aPelajar = await agenda([pra, remaja], [pelajar]);
    const aMandiri = await agenda([remaja], [mandiri]);

    await old.exec(readFileSync(migrationFiles().find((f) => f.includes("0026_jenjang_pra_nikah"))!, "utf8"));

    const jenjangOf = async (id: string) =>
      one<{ j: string; k: string | null }>(`SELECT j.name j, g.kategori_id k FROM generus g JOIN jenjang j ON j.id = g.jenjang_id WHERE g.id = $1`, [id]);
    expect(await jenjangOf(sma)).toEqual({ j: "Remaja", k: null });
    expect(await jenjangOf(kuliah)).toEqual({ j: "Pra-Nikah", k: null });
    expect(await jenjangOf(kerja)).toEqual({ j: "Pra-Nikah", k: null });
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM jenjang_kategori k JOIN jenjang j ON j.id = k.jenjang_id WHERE j.name = 'Remaja'`)).n).toBe(0);

    // Capaian tiap generus tetap ada & mengikuti target jenjangnya sekarang.
    const capaian = async (g: string) =>
      (await old.query<{ title: string; jn: string }>(
        `SELECT m.title, j.name jn FROM achievements a JOIN period_targets t ON t.id = a.target_id JOIN materi m ON m.id = t.materi_id
         JOIN jenjang j ON j.id = t.jenjang_id WHERE a.generus_id = $1 ORDER BY m.title`,
        [g],
      )).rows;
    expect(await capaian(sma)).toEqual([{ title: "semua", jn: "Remaja" }]);
    expect(await capaian(kerja)).toEqual([
      { title: "mandiri", jn: "Pra-Nikah" },
      { title: "semua", jn: "Pra-Nikah" },
    ]);
    expect(await capaian(kuliah)).toEqual([{ title: "semua", jn: "Pra-Nikah" }]);
    const targetsOf = async (jenjang: string) =>
      (await old.query<{ title: string; k: string | null }>(
        `SELECT m.title, t.kategori_id k FROM period_targets t JOIN materi m ON m.id = t.materi_id JOIN jenjang j ON j.id = t.jenjang_id WHERE j.name = $1 ORDER BY m.title`,
        [jenjang],
      )).rows.map((r) => [r.title, r.k]);
    expect(await targetsOf("Remaja")).toEqual([["kelompok", null], ["semua", null]]);
    expect(await targetsOf("Pra-Nikah")).toEqual([["kelompok", null], ["mandiri", null], ["semua", null]]);
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM target_deliveries`)).n).toBe(2);

    const sasaran = async (id: string) =>
      (await old.query<{ name: string }>(`SELECT g.name FROM agendas a JOIN generus g ON app.agenda_is_target(a, g) WHERE a.id = $1 ORDER BY g.name`, [id])).rows.map((r) => r.name);
    expect(await sasaran(aRemaja)).toEqual(["kerja", "kuliah", "sma"]);
    expect(await sasaran(aPelajar)).toEqual(["sma", "smp"]);
    expect(await sasaran(aMandiri)).toEqual(["kerja", "kuliah"]);
    expect((await one<{ n: number }>(`SELECT count(*)::int n FROM agendas WHERE cardinality(target_kategori_ids) > 0`)).n).toBe(0);
    await old.close();
  }, 120_000);
});

describe("migrasi 0027: Caberawit tanpa PAUD/TK & SD", () => {
  it("mengosongkan kategori generus, target, dan sasaran agenda, lalu menghapus semua kategori", async () => {
    const old = await createTestDb({ before: "0027_tanpa_kategori" });
    const one = async <T>(sql: string, params: unknown[] = []) => (await old.query<T>(sql, params)).rows[0];
    const d = (await one<{ id: string }>(`INSERT INTO units (level, name) VALUES ('daerah', 'X') RETURNING id`)).id;
    const ds = (await one<{ id: string }>(`INSERT INTO units (level, name, parent_id) VALUES ('desa', 'Y', $1) RETURNING id`, [d])).id;
    const kel = (await one<{ id: string }>(`INSERT INTO units (level, name, parent_id) VALUES ('kelompok', 'Z', $1) RETURNING id`, [ds])).id;
    const cab = (await one<{ id: string }>(`SELECT id FROM jenjang WHERE name = 'Caberawit'`)).id;
    const kt = (n: string) => one<{ id: string }>(`SELECT id FROM jenjang_kategori WHERE name = $1`, [n]).then((r) => r.id);
    const [paud, sd] = [await kt("PAUD/TK"), await kt("SD")];
    const gen = async (name: string, kategori: string) =>
      (await one<{ id: string }>(
        `INSERT INTO generus (kelompok_id, name, gender, birth_date, jenjang_id, kategori_id) VALUES ($1, $2, 'L', '2018-01-01', $3, $4) RETURNING id`,
        [kel, name, cab, kategori],
      )).id;
    await gen("tk", paud);
    await gen("sd", sd);
    const period = (await one<{ id: string }>(
      `INSERT INTO curriculum_periods (name, semester, starts_on, ends_on, published_at) VALUES ('P', 'ganjil', '2026-07-01', '2026-12-31', now()) RETURNING id`,
    )).id;
    const materi = (await one<{ id: string }>(`INSERT INTO materi (aspek, mapel, title) VALUES ('alim', 'M', 'doa') RETURNING id`)).id;
    await old.query(`INSERT INTO period_targets (period_id, jenjang_id, kategori_id, aspek, mapel, materi_id) VALUES ($1, $2, $3, 'alim', 'M', $4)`, [period, cab, sd, materi]);
    const agenda = (await one<{ id: string }>(
      `INSERT INTO agendas (unit_id, title, starts_at, ends_at, late_after, delegate_until, target_jenjang_ids, target_kategori_ids)
       VALUES ($1, 'A', now(), now() + interval '2 hour', now(), now() + interval '2 day', $2::uuid[], $3::uuid[]) RETURNING id`,
      [d, [cab], [sd]],
    )).id;

    await old.exec(readFileSync(migrationFiles().find((f) => f.includes("0027_tanpa_kategori"))!, "utf8"));

    const n = async (sql: string) => (await one<{ n: number }>(`SELECT count(*)::int n FROM (${sql}) x`)).n;
    expect(await n(`SELECT 1 FROM jenjang_kategori`)).toBe(0);
    expect(await n(`SELECT 1 FROM generus WHERE kategori_id IS NOT NULL`)).toBe(0);
    expect(await n(`SELECT 1 FROM period_targets WHERE kategori_id IS NOT NULL`)).toBe(0);
    const sasaran = (await old.query<{ name: string }>(
      `SELECT g.name FROM agendas a JOIN generus g ON app.agenda_is_target(a, g) WHERE a.id = $1 ORDER BY g.name`,
      [agenda],
    )).rows.map((r) => r.name);
    expect(sasaran).toEqual(["sd", "tk"]);
    // Pemicu aktif kembali: Caberawit kini cukup tanpa kategori.
    await expect(
      old.query(`INSERT INTO generus (kelompok_id, name, gender, birth_date, jenjang_id) VALUES ($1, 'baru', 'P', '2019-01-01', $2)`, [kel, cab]),
    ).resolves.toBeTruthy();
    await old.close();
  }, 120_000);
});
