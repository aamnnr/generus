"use client";

import { useEffect, useRef } from "react";
import { Toast } from "@base-ui/react/toast";
import { CircleAlertIcon, CircleCheckIcon, XIcon } from "lucide-react";
import { cn } from "cn";

// Notifikasi singkat setelah menyimpan. Satu <Toaster/> dipasang di layout akar; komponen
// mana pun cukup memanggil `notify(...)`, atau membungkus Server Action dengan `withToast`.
// Toast tetap terlihat walau form panjang sudah digulir (pesan di atas form sering tak terlihat).

const manager = Toast.createToastManager();

export type ToastType = "success" | "error";

export function notify(message: string, type: ToastType = "success") {
  manager.add({
    description: message,
    type,
    // Error dibacakan pembaca layar segera dan tampil lebih lama.
    priority: type === "error" ? "high" : "low",
    timeout: type === "error" ? 6000 : 3500,
  });
}

/**
 * Bungkus aksi untuk `useActionState`: `ok` → toast sukses, `error` → toast error.
 * Toast dikirim saat aksi selesai, jadi tetap muncul walau form-nya hilang setelah simpan
 * (mis. baris yang dihapus).
 */
export function withToast<S extends { ok?: string; error?: string }>(action: (prev: S, fd: FormData) => Promise<S>) {
  return async (prev: S, fd: FormData): Promise<S> => {
    const res = await action(prev, fd);
    if (res.error) notify(res.error, "error");
    else if (res.ok) notify(res.ok);
    return res;
  };
}

/**
 * Toast untuk pesan yang dibawa lewat URL setelah redirect (mis. `?pesan=dibuat`), karena
 * aksi yang redirect tidak mengembalikan hasil ke form. Parameter dihapus dari URL agar
 * toast tidak muncul lagi saat halaman dimuat ulang.
 */
export function FlashToast({ message, type = "success", param = "pesan" }: { message?: string | null; type?: ToastType; param?: string }) {
  const shown = useRef(false);
  useEffect(() => {
    if (!message || shown.current) return;
    shown.current = true;
    notify(message, type);
    const url = new URL(window.location.href);
    url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
  }, [message, type, param]);
  return null;
}

/** Seperti FlashToast, tetapi membaca parameter di browser (halaman yang tidak membaca searchParams). */
export function UrlFlash({ messages, param = "pesan" }: { messages: Record<string, string>; param?: string }) {
  const shown = useRef(false);
  useEffect(() => {
    if (shown.current) return;
    const url = new URL(window.location.href);
    const message = messages[url.searchParams.get(param) ?? ""];
    if (!message) return;
    shown.current = true;
    notify(message);
    url.searchParams.delete(param);
    window.history.replaceState(window.history.state, "", url);
  }, [messages, param]);
  return null;
}

export function Toaster() {
  return (
    <Toast.Provider toastManager={manager} limit={3}>
      <Toast.Portal>
        {/* HP: di atas (tab bawah & dialog konfirmasi ada di bawah). Desktop: kanan bawah. */}
        <Toast.Viewport className="fixed top-[calc(env(safe-area-inset-top)+0.75rem)] left-1/2 z-[95] flex w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 flex-col gap-2 outline-none lg:top-auto lg:right-6 lg:bottom-6 lg:left-auto lg:translate-x-0">
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function ToastList() {
  const { toasts } = Toast.useToastManager();
  return toasts.map((t) => {
    const error = t.type === "error";
    const Icon = error ? CircleAlertIcon : CircleCheckIcon;
    return (
      <Toast.Root
        key={t.id}
        toast={t}
        className="flex items-start gap-3 rounded-2xl border bg-card p-3.5 pr-2.5 text-card-foreground shadow-float transition-[opacity,transform] duration-200 select-none data-ending-style:-translate-y-2 data-ending-style:opacity-0 data-limited:hidden data-starting-style:-translate-y-2 data-starting-style:opacity-0 lg:data-ending-style:translate-y-2 lg:data-starting-style:translate-y-2"
      >
        <span
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-xl",
            error ? "bg-status-alpa-soft text-destructive" : "bg-status-hadir-soft text-status-hadir",
          )}
        >
          <Icon className="size-4.5" strokeWidth={2.25} aria-hidden />
        </span>
        <Toast.Description className="min-w-0 flex-1 self-center text-sm font-medium" />
        <Toast.Close aria-label="Tutup" className="tap -m-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted">
          <XIcon className="size-4" aria-hidden />
        </Toast.Close>
      </Toast.Root>
    );
  });
}
