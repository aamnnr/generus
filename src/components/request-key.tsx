"use client";

import { useEffect, useRef } from "react";

/**
 * Kunci idempotensi untuk form "buat". Diisi UUID baru tepat saat form dikirim (sebelum
 * React membaca FormData), sehingga:
 * - kiriman ulang otomatis oleh Next (experimental.useOffline) membawa kunci yang sama
 *   → server memakai hasil pertama, tidak membuat data dobel;
 * - kiriman baru (data lain, atau form yang dibuka lagi dari cache) selalu kunci baru.
 * Server: lib/action.ts (`requestKey`, `once`).
 */
export function RequestKey() {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const input = ref.current;
    const form = input?.form;
    if (!input || !form) return;
    const fresh = () => {
      input.value = crypto.randomUUID();
    };
    form.addEventListener("submit", fresh, { capture: true });
    return () => form.removeEventListener("submit", fresh, { capture: true });
  }, []);
  return <input ref={ref} type="hidden" name="requestId" defaultValue="" />;
}
