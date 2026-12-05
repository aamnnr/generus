import "server-only";
import { sql } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";

/**
 * Pembatas laju berjendela tetap yang disimpan di Postgres (tabel UNLOGGED rate_limits),
 * sehingga berlaku untuk semua instance serverless Vercel sekaligus.
 * Penambahan hitungan memakai satu UPSERT atomik: aman dari race condition.
 *
 *   const r = await limits.exportExcel.hit(user.id);
 *   if (!r.allowed) return `Coba lagi dalam ${formatWait(r.retryAfterSec)}`;
 */
export class RateLimiter {
  constructor(
    readonly bucket: string,
    readonly opts: { limit: number; windowSec: number },
  ) {}

  /** Catat satu percobaan; `allowed` false bila batas jendela ini sudah terlampaui. */
  async hit(key: string): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
    const { limit, windowSec } = this.opts;
    const rows = await db().execute<{ hits: number; retry: number }>(sql`
      INSERT INTO rate_limits AS r (bucket, key, hits, window_start)
      VALUES (${this.bucket}, ${key}, 1, now())
      ON CONFLICT (bucket, key) DO UPDATE SET
        hits = CASE WHEN r.window_start < now() - make_interval(secs => ${windowSec}) THEN 1 ELSE r.hits + 1 END,
        window_start = CASE WHEN r.window_start < now() - make_interval(secs => ${windowSec}) THEN now() ELSE r.window_start END
      RETURNING hits, ceil(extract(epoch FROM r.window_start + make_interval(secs => ${windowSec}) - now()))::int AS retry`);
    const { hits, retry } = rows[0];
    return { allowed: hits <= limit, remaining: Math.max(0, limit - hits), retryAfterSec: Math.max(1, retry) };
  }

  /**
   * Cek tanpa menambah hitungan: `allowed` false bila jendela ini sudah mencapai batas.
   * Dipakai untuk batas yang hanya menghitung kegagalan (hit dipanggil saat gagal saja).
   */
  async peek(key: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
    const { limit, windowSec } = this.opts;
    const rows = await db().execute<{ hits: number; retry: number }>(sql`
      SELECT hits, ceil(extract(epoch FROM window_start + make_interval(secs => ${windowSec}) - now()))::int AS retry
      FROM rate_limits
      WHERE bucket = ${this.bucket} AND key = ${key} AND window_start >= now() - make_interval(secs => ${windowSec})`);
    const row = rows[0];
    return { allowed: !row || row.hits < limit, retryAfterSec: Math.max(1, row?.retry ?? 0) };
  }

  /** Lupakan hitungan (mis. setelah login berhasil). */
  async reset(key: string): Promise<void> {
    await db().execute(sql`DELETE FROM rate_limits WHERE bucket = ${this.bucket} AND key = ${key}`);
  }
  // Baris kedaluwarsa dibersihkan app.housekeeping() (dijadwalkan scripts/db-cron.ts).
}

/** IP klien. Di Vercel `x-real-ip`/`x-forwarded-for` diisi ulang oleh platform, tidak bisa dipalsukan. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "lokal";
}

export const formatWait = (sec: number) => (sec >= 90 ? `${Math.ceil(sec / 60)} menit` : `${sec} detik`);

// Batas yang dipakai aplikasi (Supabase Auth juga punya batas sendiri per IP server).
export const limits = {
  /** Gagal login per email dari satu IP: 5 kali per 15 menit (orang lain tidak bisa mengunci akun Anda dari jauh). */
  loginAccount: new RateLimiter("login-akun", { limit: 5, windowSec: 15 * 60 }),
  /** Gagal login per email dari semua IP: rem untuk tebakan tersebar, 50 per jam. */
  loginAccountTotal: new RateLimiter("login-akun-total", { limit: 50, windowSec: 60 * 60 }),
  /** Gagal login per IP (satu masjid bisa berbagi IP; login berhasil tidak dihitung): 30 per 15 menit. */
  loginIp: new RateLimiter("login-ip", { limit: 30, windowSec: 15 * 60 }),
  /** Ganti password (cek password lama) per akun. */
  passwordChange: new RateLimiter("password-change", { limit: 5, windowSec: 15 * 60 }),
  /** Import Excel (periksa + simpan) per akun. */
  importExcel: new RateLimiter("import-excel", { limit: 20, windowSec: 10 * 60 }),
  /** Unduh laporan Excel per akun. */
  exportExcel: new RateLimiter("export-excel", { limit: 20, windowSec: 10 * 60 }),
  /** Unduh daftar peserta untuk pemindai per akun. */
  roster: new RateLimiter("roster", { limit: 30, windowSec: 10 * 60 }),
  /** Buat akun / reset password (memanggil Supabase Auth admin) per superadmin. */
  accountAdmin: new RateLimiter("akun-admin", { limit: 30, windowSec: 10 * 60 }),
};
