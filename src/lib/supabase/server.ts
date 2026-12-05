import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { env, serviceRoleKey } from "@/lib/env";

/**
 * Klien Supabase dengan sesi dari cookie. Buat baru per request.
 *
 * Secara default klien ini HANYA MEMBACA cookie: refresh sesi dilakukan oleh
 * proxy.ts. Menulis cookie di tengah render/Server Action biasa membuat Next
 * gagal membaca cookie saat me-render ulang halaman (InvariantError). Hanya
 * aksi yang memang mengubah sesi (login, logout, ganti password) yang memakai
 * `{ writeCookies: true }`.
 */
export async function createSupabaseServer({ writeCookies = false } = {}) {
  const cookieStore = await cookies();
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = env();
  return createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        if (!writeCookies) return;
        for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
      },
    },
  });
}

/**
 * Klien service role untuk operasi admin Auth (buat akun, reset password).
 * Melewati RLS: panggil HANYA setelah memastikan pemanggil superadmin.
 */
export function createSupabaseAdmin() {
  return createClient(env().NEXT_PUBLIC_SUPABASE_URL, serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Cek password tanpa menyentuh sesi di cookie: masuk dengan klien tanpa penyimpanan,
 * lalu langsung cabut sesi sementara itu.
 */
export async function verifyPassword(email: string, password: string): Promise<boolean> {
  if (!password) return false;
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = env();
  const client = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) return false;
  await client.auth.signOut({ scope: "local" }).catch(() => {});
  return true;
}

/**
 * Cabut semua sesi seorang pengguna (semua perangkat): hapus baris auth.sessions (refresh
 * token ikut terhapus lewat FK). Token akses yang sudah terbit tetap berlaku sampai
 * kedaluwarsa (±1 jam), tetapi tidak bisa diperbarui lagi.
 * Panggil HANYA setelah memastikan pemanggil berhak atas akun itu (lewat RLS).
 */
export async function revokeSessions(userId: string): Promise<void> {
  await db().execute(sql`DELETE FROM auth.sessions WHERE user_id = ${userId}::uuid`);
}
