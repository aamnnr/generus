import { z } from "zod";

// Utilitas bersama untuk server action berbasis <form>.

/**
 * Isian form sebagai objek string, untuk zod & untuk mengisi ulang form saat error.
 * `multi` = nama field yang boleh bernilai banyak (checkbox), dikembalikan sebagai array.
 * `_n` acak memaksa form dirender ulang dengan nilai ini.
 */
export function formValues<M extends string = never>(fd: FormData, multi: readonly M[] = []): Record<string, string> & Record<M, string[]> {
  const out: Record<string, string | string[]> = { _n: crypto.randomUUID() };
  for (const key of new Set(fd.keys())) {
    const all = fd.getAll(key).filter((v): v is string => typeof v === "string");
    out[key] = (multi as readonly string[]).includes(key) ? all : (all[0] ?? "");
  }
  return out as Record<string, string> & Record<M, string[]>;
}

/** Teks opsional: kosong → null, dengan batas panjang. */
export const optionalText = (max = 200) =>
  z
    .string()
    .trim()
    .max(max, `Maksimal ${max} karakter`)
    .optional()
    .transform((v) => v || null);

/** UUID dari form tanpa melempar error (form palsu/rusak → null, bukan halaman error 500). */
export function formUuid(fd: FormData, name: string): string | null {
  const r = z.string().uuid().safeParse(fd.get(name));
  return r.success ? r.data : null;
}
