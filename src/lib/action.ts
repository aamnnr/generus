import "server-only";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { withRls, type JwtClaims, type RlsTx } from "@/db/rls";
import { ActionError, dbErrorMessage } from "@/lib/db-error";

// Kerangka bersama server action: jalankan query atas nama user (RLS) dalam satu
// transaksi, ubah error menjadi pesan yang aman ditampilkan, dan cegah aksi "buat"
// dobel saat dikirim ulang otomatis (experimental.useOffline).

export { ActionError };

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Jalankan `fn` dalam transaksi RLS. Error apa pun → `{ ok: false, error }` dengan pesan
 * ramah (trigger P0001, unik, FK, RLS, atau `throw new ActionError("…")`).
 * `redirect()` harus dipanggil SETELAH mutate, di luar fungsi ini.
 */
export async function mutate<T>(claims: JwtClaims, fn: (tx: RlsTx) => Promise<T>, fallback?: string): Promise<Result<T>> {
  try {
    return { ok: true, data: await withRls(claims, fn) };
  } catch (err) {
    return { ok: false, error: dbErrorMessage(err, fallback) };
  }
}

/** Baris hasil `.returning()` harus ada; kosong berarti disaring RLS (di luar akses). */
export function first<T>(rows: T[], message = "Anda tidak punya akses untuk tindakan ini."): T {
  if (rows.length === 0) throw new ActionError(message);
  return rows[0];
}

/** Nama field tersembunyi berisi kunci idempotensi (lihat components/request-key.tsx). */
export const REQUEST_KEY_FIELD = "requestId";

/** Kunci idempotensi dari form; null bila tidak ada/rusak (aksi tetap jalan tanpa perlindungan). */
export function requestKey(fd: FormData): string | null {
  const r = z.string().uuid().safeParse(fd.get(REQUEST_KEY_FIELD));
  return r.success ? r.data : null;
}

/**
 * Jalankan `run` sekali per kunci, di dalam transaksi yang sama dengan perubahannya.
 * Kiriman ulang dengan kunci yang sama mengembalikan hasil pertama tanpa membuat data baru.
 * Kiriman bersamaan menunggu kunci baris yang pertama (INSERT … ON CONFLICT), jadi aman
 * dari race. Bila transaksi pertama gagal, kuncinya ikut batal sehingga bisa dicoba lagi.
 * Simpan hanya data yang aman disimpan (mis. id), jangan password.
 */
export async function once<T>(tx: RlsTx, key: string | null, scope: string, run: () => Promise<T>): Promise<T> {
  if (!key) return run();
  const claimed = await tx.execute(sql`
    INSERT INTO idempotency_keys (key, user_id, scope) VALUES (${key}, auth.uid(), ${scope})
    ON CONFLICT (key) DO NOTHING RETURNING key`);
  if (claimed.length === 0) {
    const [prev] = await tx.execute<{ scope: string; result: T | null }>(
      sql`SELECT scope, result FROM idempotency_keys WHERE key = ${key}`,
    );
    if (!prev || prev.scope !== scope || prev.result === null) {
      throw new ActionError("Permintaan ini sudah diproses. Muat ulang halaman lalu periksa hasilnya.");
    }
    return prev.result;
  }
  const result = await run();
  await tx.execute(sql`UPDATE idempotency_keys SET result = ${JSON.stringify(result ?? null)}::jsonb WHERE key = ${key}`);
  return result;
}
