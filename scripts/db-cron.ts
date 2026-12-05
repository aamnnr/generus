/**
 * Menjadwalkan tugas berkala di Supabase dengan pg_cron:
 *   - penguncian presensi otomatis (tiap 15 menit),
 *   - pembersihan rate limit & kunci idempotensi lama (tiap hari 03.00 UTC).
 *
 *   pnpm db:cron            # pasang/perbarui jadwal
 *   pnpm db:cron --remove   # hapus jadwal
 *
 * Tanpa jadwal ini aplikasi tetap mengunci agenda yang lewat batas setiap kali
 * halaman Agenda dibuka; jadwal memastikan alpa terisi walau tidak ada yang membuka.
 * Butuh ekstensi pg_cron (Supabase → Database → Extensions, atau dibuat di sini).
 */
import "dotenv/config";
import postgres from "postgres";

const JOBS = [
  { name: "generus-lock-agendas", schedule: "*/15 * * * *", command: "SELECT app.lock_due_agendas()" },
  { name: "generus-housekeeping", schedule: "0 3 * * *", command: "SELECT app.housekeeping()" },
];

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL belum diisi (lihat .env.example)");
  const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
  try {
    if (process.argv.includes("--remove")) {
      for (const { name } of JOBS) {
        await sql`SELECT cron.unschedule(${name}) WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = ${name})`;
        console.log(`✓ Jadwal ${name} dihapus`);
      }
      return;
    }
    await sql`CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog`;
    for (const { name, schedule, command } of JOBS) {
      await sql`SELECT cron.schedule(${name}, ${schedule}, ${command})`;
      const [job] = await sql`SELECT schedule, command FROM cron.job WHERE jobname = ${name}`;
      console.log(`✓ Jadwal ${name} aktif: ${job.schedule} → ${job.command}`);
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error("✗", err instanceof Error ? err.message : err);
  process.exit(1);
});
