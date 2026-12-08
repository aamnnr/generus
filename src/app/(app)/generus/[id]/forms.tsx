"use client";

import { useActionState, useState } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { TreeUnit } from "@/components/unit-picker";
import { changeStatus, deleteGenerus, mutateGenerus, reissueCard, type GenerusFormState } from "../actions";
import { KelompokSelect } from "../generus-form";
import { confirmSubmit } from "@/components/confirm";
import { withToast } from "@/components/toast";
import { DateInput } from "@/components/ui/date-input";

function Message({ state }: { state: GenerusFormState }) {
  if (state.error)
    return (
      <Alert variant="destructive">
        <AlertDescription>{state.error}</AlertDescription>
      </Alert>
    );
  return null;
}

const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Tandai Merantau / Menikah / Pindah Sambung. */
export function StatusForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(withToast(changeStatus), {});
  const [today] = useState(todayLocal);
  return (
    <form
      key={state.values?._n}
      action={action}
      className="flex flex-col gap-3"
      onSubmit={confirmSubmit({
        title: "Ubah status generus?",
        description: "Generus ini tidak akan dihitung lagi di agenda & target, dan kartu QR-nya nonaktif.",
        confirmLabel: "Ubah status",
      })}
    >
      <Message state={state} />
      <input type="hidden" name="id" value={id} />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="status">Status baru</Label>
          <NativeSelect id="status" name="status" required defaultValue={state.values?.status ?? ""}>
            <NativeSelectOption value="" disabled>
              Pilih
            </NativeSelectOption>
            <NativeSelectOption value="merantau">Merantau (sementara di luar daerah)</NativeSelectOption>
            <NativeSelectOption value="menikah">Menikah</NativeSelectOption>
            <NativeSelectOption value="pindah_sambung">Pindah Sambung (keluar daerah)</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="statusDate">Tanggal</Label>
          <DateInput id="statusDate" name="statusDate" max={today} defaultValue={state.values?.statusDate ?? today} required />
        </div>
        <div className="flex flex-col gap-2 sm:col-span-2">
          <Label htmlFor="statusNote">Keterangan (opsional)</Label>
          <Input id="statusNote" name="statusNote" defaultValue={state.values?.statusNote ?? ""} placeholder="mis. kerja di Jakarta / pindah ke Daerah X" />
        </div>
      </div>
      <Button type="submit" variant="outline" disabled={pending} className="w-fit">
        Simpan status
      </Button>
    </form>
  );
}

export function ReactivateForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(withToast(changeStatus), {});
  const [today] = useState(todayLocal);
  return (
    <form action={action} className="flex flex-col gap-3">
      <Message state={state} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="status" value="aktif" />
      <input type="hidden" name="statusDate" value={today} />
      <Button type="submit" variant="outline" disabled={pending} className="w-fit">
        Aktifkan kembali
      </Button>
    </form>
  );
}

export function MutateForm({ id, units }: { id: string; units: TreeUnit[] }) {
  const [state, action, pending] = useActionState(withToast(mutateGenerus), {});
  const targets = units.filter((u) => u.selectable);
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      onSubmit={confirmSubmit({ title: "Pindahkan generus ke kelompok lain?", description: "Generus akan dikelola kelompok tujuan; kelompok asal tidak bisa mengubah datanya lagi.", confirmLabel: "Pindahkan" })}
    >
      <Message state={state} />
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-col gap-2">
        <Label htmlFor="kelompokId">Kelompok tujuan</Label>
        <KelompokSelect units={units} name="kelompokId" />
      </div>
      <Button type="submit" variant="outline" disabled={pending || targets.length === 0} className="w-fit">
        Pindahkan
      </Button>
    </form>
  );
}

export function DeleteForm({ id, name }: { id: string; name: string }) {
  const [state, action, pending] = useActionState(withToast(deleteGenerus), {});
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      onSubmit={confirmSubmit({ title: `Hapus permanen data ${name}?`, description: "Gunakan hanya untuk data yang salah input. Riwayat presensi & capaiannya ikut terhapus.", confirmLabel: "Hapus permanen", destructive: true })}
    >
      <Message state={state} />
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="destructive" disabled={pending} className="w-fit">
        Hapus data
      </Button>
    </form>
  );
}

export function ReissueCardForm({ id }: { id: string }) {
  const [state, action, pending] = useActionState(withToast(reissueCard), {});
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      onSubmit={confirmSubmit({ title: "Terbitkan kartu baru?", description: "Kartu lama langsung tidak bisa dipakai untuk presensi.", confirmLabel: "Terbitkan kartu" })}
    >
      <Message state={state} />
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" size="sm" disabled={pending} className="w-fit">
        Terbitkan ulang kartu (kartu hilang)
      </Button>
    </form>
  );
}
