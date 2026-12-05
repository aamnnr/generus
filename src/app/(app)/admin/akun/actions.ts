"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { idempotencyKeys, profiles, userRoles } from "@/db/schema";
import { ActionError, first, mutate, requestKey } from "@/lib/action";
import { requireSuperadmin, type AppRole } from "@/lib/auth";
import { formUuid, formValues, optionalText } from "@/lib/form";
import { generateTempPassword } from "@/lib/password";
import { formatWait, limits } from "@/lib/rate-limit";
import { createSupabaseAdmin, revokeSessions } from "@/lib/supabase/server";

// Semua aksi di sini hanya untuk superadmin; diperiksa ulang di setiap aksi
// (requireSuperadmin) dan sekali lagi oleh RLS di database. Superadmin daerah
// hanya boleh mengelola akun yang semua perannya ada di daerahnya, jadi aksi yang
// memakai Supabase Admin (melewati RLS) selalu didahului perubahan lewat RLS.

export interface AccountFormState {
  error?: string;
  ok?: string;
  /** Password sementara; ditampilkan sekali agar bisa diteruskan ke pemilik akun. */
  tempPassword?: string;
  accountId?: string;
  email?: string;
  /** Isian terakhir, agar form tidak kosong lagi setelah error. */
  values?: Record<string, string>;
}

const ROLES = ["superadmin", "kurikulum", "admin", "kyai"] as const satisfies readonly AppRole[];

const tooMany = async (userId: string) => {
  const r = await limits.accountAdmin.hit(userId);
  return r.allowed ? null : `Terlalu banyak permintaan. Coba lagi dalam ${formatWait(r.retryAfterSec)}.`;
};

const createSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 huruf"),
  email: z.string().trim().toLowerCase().email("Email tidak valid"),
  phone: optionalText(40),
  role: z.enum(ROLES, { message: "Pilih peran" }),
  unitId: z.string().uuid("Pilih unit"),
});

export async function createAccount(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await requireSuperadmin();
  const values = formValues(formData);
  const parsed = createSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { name, email, phone, role, unitId } = parsed.data;

  // Kiriman ulang otomatis (useOffline) membawa kunci yang sama: jangan membuat akun kedua,
  // dan password sementara tidak disimpan sehingga tidak bisa ditampilkan lagi.
  const key = requestKey(formData);
  const replayed = async () => {
    if (!key) return null;
    const res = await mutate(me.claims, (tx) =>
      tx.select({ result: idempotencyKeys.result }).from(idempotencyKeys).where(eq(idempotencyKeys.key, key)),
    );
    const id = res.ok ? (res.data[0]?.result as { id?: string } | null)?.id : undefined;
    if (!id) return null;
    return {
      ok: `Akun ${name} sudah dibuat sebelumnya. Password sementara tidak bisa ditampilkan lagi; gunakan Reset password di halaman akun.`,
      accountId: id,
      email,
    };
  };
  const prev = await replayed();
  if (prev) return prev;
  const limited = await tooMany(me.id);
  if (limited) return { error: limited, values };

  const admin = createSupabaseAdmin();
  const tempPassword = generateTempPassword();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { name },
  });
  if (error) {
    if (error.code === "email_exists") return (await replayed()) ?? { error: "Email sudah dipakai akun lain.", values };
    return { error: "Gagal membuat akun di Supabase Auth.", values };
  }

  const userId = data.user.id;
  const res = await mutate(me.claims, async (tx) => {
    // Peran dulu: profil baru hanya boleh diubah setelah akunnya masuk lingkup pemanggil.
    await tx.insert(userRoles).values({ userId, unitId, role });
    await tx.update(profiles).set({ name, phone, mustChangePassword: true }).where(eq(profiles.id, userId));
    if (key) {
      await tx.execute(sql`
        INSERT INTO idempotency_keys (key, user_id, scope, result)
        VALUES (${key}, auth.uid(), 'akun.create', ${JSON.stringify({ id: userId })}::jsonb)
        ON CONFLICT (key) DO NOTHING`);
    }
  });
  if (!res.ok) {
    // Batalkan akun auth agar tidak ada akun tanpa peran yang valid.
    await admin.auth.admin.deleteUser(userId);
    return { error: res.error, values };
  }

  revalidatePath("/admin/akun");
  return { ok: `Akun ${name} dibuat.`, tempPassword, accountId: userId, email };
}

const profileSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2, "Nama minimal 2 huruf"),
  phone: optionalText(40),
});

export async function updateProfile(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await requireSuperadmin();
  const values = formValues(formData);
  const parsed = profileSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { id, name, phone } = parsed.data;
  const res = await mutate(me.claims, async (tx) =>
    first(await tx.update(profiles).set({ name, phone }).where(eq(profiles.id, id)).returning({ id: profiles.id }), OUTSIDE),
  );
  if (!res.ok) return { error: res.error, values };
  revalidatePath(`/admin/akun/${id}`);
  return { ok: "Profil disimpan.", values };
}

const roleSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(ROLES, { message: "Pilih peran" }),
  unitId: z.string().uuid("Pilih unit"),
});

export async function addRole(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await requireSuperadmin();
  const values = formValues(formData);
  const parsed = roleSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const res = await mutate(me.claims, (tx) => tx.insert(userRoles).values(parsed.data));
  if (!res.ok) return { error: res.error, values };
  revalidatePath(`/admin/akun/${parsed.data.userId}`);
  return { ok: "Peran ditambahkan." };
}

const OUTSIDE = "Akun ini di luar wilayah Anda.";

export async function removeRole(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await requireSuperadmin();
  const userId = formUuid(formData, "userId");
  const roleId = formUuid(formData, "roleId");
  if (!userId || !roleId) return { error: "Peran tidak valid." };
  const res = await mutate(me.claims, async (tx) => {
    const target = first(await tx.select().from(userRoles).where(eq(userRoles.id, roleId)), "Peran sudah dihapus.");
    // Cegah superadmin mengunci dirinya sendiri.
    if (target.userId === me.id && target.role === "superadmin") {
      throw new ActionError("Peran superadmin milik Anda sendiri tidak bisa dihapus.");
    }
    first(
      await tx
        .delete(userRoles)
        .where(and(eq(userRoles.id, roleId), eq(userRoles.userId, userId)))
        .returning({ id: userRoles.id }),
      OUTSIDE,
    );
  });
  if (!res.ok) return { error: res.error };
  revalidatePath(`/admin/akun/${userId}`);
  return { ok: "Peran dihapus." };
}

export async function setActive(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await requireSuperadmin();
  const id = formUuid(formData, "id");
  if (!id) return { error: "Akun tidak valid." };
  if (id === me.id) return { error: "Akun sendiri tidak bisa dinonaktifkan." };
  const active = formData.get("active") === "true";

  // Lewat RLS dulu: membuktikan akun ini dalam lingkup pemanggil.
  const res = await mutate(me.claims, async (tx) =>
    first(await tx.update(profiles).set({ active }).where(eq(profiles.id, id)).returning({ id: profiles.id }), OUTSIDE),
  );
  if (!res.ok) return { error: res.error };
  // Blokir juga di Auth agar tidak bisa login, lalu keluarkan dari semua perangkat.
  const { error } = await createSupabaseAdmin().auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  if (error) return { error: "Status akun tersimpan, tetapi gagal memperbarui Supabase Auth. Coba lagi." };
  if (!active) await revokeSessions(id);
  revalidatePath(`/admin/akun/${id}`);
  revalidatePath("/admin/akun");
  return { ok: active ? "Akun diaktifkan." : "Akun dinonaktifkan dan dikeluarkan dari semua perangkat." };
}

export async function resetPassword(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const me = await requireSuperadmin();
  const id = formUuid(formData, "id");
  if (!id) return { error: "Akun tidak valid." };
  if (id === me.id) return { error: "Untuk akun sendiri, gunakan menu Ganti password." };
  const limited = await tooMany(me.id);
  if (limited) return { error: limited };

  // Lewat RLS dulu: gagal bila akun ini di luar lingkup pemanggil.
  const res = await mutate(me.claims, async (tx) =>
    first(
      await tx.update(profiles).set({ mustChangePassword: true }).where(eq(profiles.id, id)).returning({ id: profiles.id }),
      OUTSIDE,
    ),
  );
  if (!res.ok) return { error: res.error };
  const tempPassword = generateTempPassword();
  const { error } = await createSupabaseAdmin().auth.admin.updateUserById(id, { password: tempPassword });
  if (error) return { error: "Gagal mereset password." };
  // Perangkat yang masih masuk dengan password lama ikut dikeluarkan.
  await revokeSessions(id);
  revalidatePath(`/admin/akun/${id}`);
  return { ok: "Password direset dan akun dikeluarkan dari semua perangkat.", tempPassword };
}
