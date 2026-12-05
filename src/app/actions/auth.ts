"use server";

import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { profiles } from "@/db/schema";
import { withRls } from "@/db/rls";
import { getCurrentUser } from "@/lib/auth";
import { MIN_PASSWORD_LENGTH } from "@/lib/password";
import { clientIp, formatWait, limits } from "@/lib/rate-limit";
import { createSupabaseServer, verifyPassword } from "@/lib/supabase/server";

export interface FormState {
  error?: string;
  email?: string;
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Email tidak valid"),
  password: z.string().min(1, "Password wajib diisi"),
});

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };

  // Supabase Auth membatasi per IP, tetapi yang terlihat olehnya IP server Vercel (sama untuk
  // semua orang). Karena itu aplikasi membatasi sendiri, hanya menghitung KEGAGALAN:
  // per IP klien, per email+IP, dan per email total.
  const ip = await clientIp();
  const account = `email:${parsed.data.email}`;
  const accountIp = `${account}|${ip}`;
  const [byIp, byAccountIp, byAccount] = await Promise.all([
    limits.loginIp.peek(ip),
    limits.loginAccount.peek(accountIp),
    limits.loginAccountTotal.peek(account),
  ]);
  if (!byIp.allowed) return { error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${formatWait(byIp.retryAfterSec)}.`, email };
  const blocked = [byAccountIp, byAccount].find((r) => !r.allowed);
  if (blocked) return { error: `Terlalu banyak percobaan untuk akun ini. Coba lagi dalam ${formatWait(blocked.retryAfterSec)}.`, email };

  const supabase = await createSupabaseServer({ writeCookies: true });
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "user_banned") return { error: "Akun Anda dinonaktifkan. Hubungi superadmin.", email };
    if (error.code === "over_request_rate_limit") return { error: "Server sedang sibuk menerima percobaan masuk. Coba lagi beberapa menit lagi.", email };
    await Promise.all([limits.loginIp.hit(ip), limits.loginAccount.hit(accountIp), limits.loginAccountTotal.hit(account)]);
    return { error: "Email atau password salah.", email };
  }
  await limits.loginAccount.reset(accountIp);
  redirect("/beranda");
}

export async function logout() {
  const supabase = await createSupabaseServer({ writeCookies: true });
  await supabase.auth.signOut();
  redirect("/login?status=keluar");
}

const passwordSchema = z
  .object({
    current: z.string().optional(),
    password: z.string().min(MIN_PASSWORD_LENGTH, `Password minimal ${MIN_PASSWORD_LENGTH} karakter`),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: "Konfirmasi password tidak sama", path: ["confirm"] });

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser({ allowPasswordChange: true });
  const parsed = passwordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  // Sesi yang tercuri tidak boleh langsung mengambil alih akun: minta password lama,
  // kecuali saat wajib mengganti password sementara (baru saja dimasukkan saat login).
  if (!user.mustChangePassword) {
    const attempt = await limits.passwordChange.hit(user.id);
    if (!attempt.allowed) return { error: `Terlalu banyak percobaan. Coba lagi dalam ${formatWait(attempt.retryAfterSec)}.` };
    if (!user.email || !(await verifyPassword(user.email, parsed.data.current ?? ""))) return { error: "Password lama salah." };
  }

  const supabase = await createSupabaseServer({ writeCookies: true });
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") return { error: "Password baru harus berbeda dari password lama." };
    if (error.code === "weak_password") return { error: "Password terlalu lemah. Gunakan kombinasi huruf dan angka." };
    return { error: "Gagal mengganti password. Coba lagi." };
  }

  await withRls(user.claims, (tx) =>
    tx.update(profiles).set({ mustChangePassword: false }).where(eq(profiles.id, user.id)),
  );
  // Keluarkan perangkat lain yang masih memakai password lama.
  await supabase.auth.signOut({ scope: "others" });
  await limits.passwordChange.reset(user.id);
  redirect("/beranda?status=password-diganti");
}
