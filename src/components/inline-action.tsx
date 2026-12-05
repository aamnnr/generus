"use client";

import { useActionState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export interface InlineActionState {
  error?: string;
  ok?: string;
}

/**
 * Tombol aksi kecil (hapus/cabut/aktifkan) di halaman server. Menampilkan pesan error
 * dari aksi di sampingnya, alih-alih gagal diam-diam.
 */
export function InlineAction({
  action,
  fields,
  children,
  variant = "ghost",
  size = "sm",
}: {
  action: (prev: InlineActionState, fd: FormData) => Promise<InlineActionState>;
  fields: Record<string, string>;
  children: ReactNode;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex items-center gap-2">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {state.error && (
        <span role="alert" className="text-xs text-destructive">
          {state.error}
        </span>
      )}
      <Button type="submit" variant={variant} size={size} disabled={pending}>
        {children}
      </Button>
    </form>
  );
}
