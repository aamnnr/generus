"use server";

import { todayIso } from "@/lib/time";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { formUuid, formValues, optionalText } from "@/lib/form";
import { generus } from "@/db/schema";
import { first, mutate, once, requestKey } from "@/lib/action";
import { requireGenerusWriter } from "@/lib/auth";

// Setiap aksi memeriksa ulang sesi; lingkup kelompok, aturan jenjang/kategori,
// status, dan mutasi ditegakkan oleh RLS & trigger di database.

export interface GenerusFormState {
  error?: string;
  ok?: string;
  values?: Record<string, string>;
}

const NO_ACCESS = "Anda tidak punya akses untuk mengubah generus ini.";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal tidak valid")
  .refine((v) => !Number.isNaN(Date.parse(v)), "Tanggal tidak valid");

const generusSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 huruf").max(120),
  gender: z.enum(["L", "P"], { message: "Pilih jenis kelamin" }),
  birthDate: isoDate
    .refine((v) => v >= "1980-01-01", "Tanggal lahir terlalu lama")
    .refine((v) => v <= todayIso(), "Tanggal lahir tidak boleh di masa depan"),
  jenjangId: z.string().uuid("Pilih jenjang"),
  kategoriId: z
    .string()
    .optional()
    .transform((v) => v || null)
    .pipe(z.string().uuid().nullable()),
  school: optionalText(120),
  guardianName: optionalText(120),
  guardianPhone: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v.replace(/[\s-]/g, "") : null))
    .refine((v) => v === null || /^(\+62|0)8\d{7,12}$/.test(v), "No. HP tidak valid (contoh 081234567890)"),
  notes: optionalText(500),
});

export async function createGenerus(_prev: GenerusFormState, formData: FormData): Promise<GenerusFormState> {
  const me = await requireGenerusWriter();
  const values = formValues(formData);
  const parsed = generusSchema.extend({ kelompokId: z.string().uuid("Pilih kelompok") }).safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };

  // Kiriman ulang otomatis (sinyal putus) memakai hasil pertama, tidak membuat generus dobel.
  const res = await mutate(me.claims, (tx) =>
    once(tx, requestKey(formData), "generus.create", async () =>
      first(await tx.insert(generus).values(parsed.data).returning({ id: generus.id })),
    ),
  );
  if (!res.ok) return { error: res.error, values };
  revalidatePath("/generus");
  redirect(`/generus/${res.data.id}?pesan=dibuat`);
}

export async function updateGenerus(_prev: GenerusFormState, formData: FormData): Promise<GenerusFormState> {
  const me = await requireGenerusWriter();
  const values = formValues(formData);
  const parsed = generusSchema.extend({ id: z.string().uuid() }).safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { id, ...data } = parsed.data;
  const res = await mutate(me.claims, async (tx) =>
    first(await tx.update(generus).set(data).where(eq(generus.id, id)).returning({ id: generus.id }), NO_ACCESS),
  );
  if (!res.ok) return { error: res.error, values };
  revalidatePath(`/generus/${id}`);
  return { ok: "Data disimpan.", values };
}

const statusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["aktif", "merantau", "pindah_sambung", "menikah"]),
  statusDate: isoDate.refine((v) => v <= todayIso(), "Tanggal tidak boleh di masa depan"),
  statusNote: optionalText(300),
});

export async function changeStatus(_prev: GenerusFormState, formData: FormData): Promise<GenerusFormState> {
  const me = await requireGenerusWriter();
  const values = formValues(formData);
  const parsed = statusSchema.safeParse(values);
  if (!parsed.success) return { error: parsed.error.issues[0].message, values };
  const { id, ...data } = parsed.data;
  const res = await mutate(me.claims, async (tx) =>
    first(await tx.update(generus).set(data).where(eq(generus.id, id)).returning({ id: generus.id }), NO_ACCESS),
  );
  if (!res.ok) return { error: res.error };
  revalidatePath(`/generus/${id}`);
  revalidatePath("/generus");
  return { ok: data.status === "aktif" ? "Generus diaktifkan kembali." : "Status disimpan." };
}

const mutateSchema = z.object({ id: z.string().uuid(), kelompokId: z.string().uuid("Pilih kelompok tujuan") });

export async function mutateGenerus(_prev: GenerusFormState, formData: FormData): Promise<GenerusFormState> {
  const me = await requireGenerusWriter();
  const parsed = mutateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { id, kelompokId } = parsed.data;
  // Trigger hanya mengizinkan admin desa/daerah yang lingkupnya mencakup asal & tujuan.
  const res = await mutate(me.claims, async (tx) =>
    first(
      await tx.update(generus).set({ kelompokId }).where(eq(generus.id, id)).returning({ id: generus.id }),
      "Anda tidak punya akses untuk memindah generus ini.",
    ),
  );
  if (!res.ok) return { error: res.error };
  revalidatePath(`/generus/${id}`);
  revalidatePath("/generus");
  return { ok: "Generus dipindahkan." };
}

export async function deleteGenerus(_prev: GenerusFormState, formData: FormData): Promise<GenerusFormState> {
  const me = await requireGenerusWriter();
  const id = formUuid(formData, "id");
  if (!id) return { error: "Generus tidak valid." };
  const res = await mutate(me.claims, async (tx) =>
    first(await tx.delete(generus).where(eq(generus.id, id)).returning({ id: generus.id }), "Anda tidak punya akses untuk menghapus generus ini."),
  );
  if (!res.ok) return { error: res.error };
  revalidatePath("/generus");
  redirect("/generus?pesan=dihapus");
}

/** Terbitkan kartu baru: token QR diganti sehingga kartu lama tidak berlaku. */
export async function reissueCard(_prev: GenerusFormState, formData: FormData): Promise<GenerusFormState> {
  const me = await requireGenerusWriter();
  const id = formUuid(formData, "id");
  if (!id) return { error: "Generus tidak valid." };
  const res = await mutate(me.claims, async (tx) =>
    first(
      await tx
        .update(generus)
        .set({ qrToken: sql`upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16))` })
        .where(eq(generus.id, id))
        .returning({ id: generus.id }),
      "Anda tidak punya akses untuk generus ini.",
    ),
  );
  if (!res.ok) return { error: res.error };
  revalidatePath(`/generus/${id}`);
  return { ok: "Kartu baru diterbitkan. Kartu lama tidak berlaku lagi; cetak kartu baru." };
}
