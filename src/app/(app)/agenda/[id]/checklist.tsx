"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useOffline } from "next/offline";
import { confirmDialog } from "@/components/confirm";
import { requestSync } from "@/components/outbox-sync";
import { notify } from "@/components/toast";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { discardRejected, enqueue, offlineDb, retryRejected, type OutboxItem } from "@/lib/offline/outbox";

type Status = "hadir" | "terlambat" | "izin" | "sakit" | "alpa";

const OPTIONS: { value: Status; short: string; label: string; active: string }[] = [
  { value: "hadir", short: "H", label: "Hadir", active: "bg-status-hadir text-white border-status-hadir" },
  { value: "terlambat", short: "T", label: "Terlambat", active: "bg-status-terlambat text-white border-status-terlambat" },
  { value: "izin", short: "I", label: "Izin", active: "bg-status-izin text-white border-status-izin" },
  { value: "sakit", short: "S", label: "Sakit", active: "bg-status-sakit text-white border-status-sakit" },
  { value: "alpa", short: "A", label: "Alpa", active: "bg-status-alpa text-white border-status-alpa" },
];

export interface ChecklistRow {
  generusId: string;
  name: string;
  gender: "L" | "P";
  kelompok: string;
  desa: string;
  status: Status | null;
  canWrite: boolean;
}

/**
 * Checklist presensi offline-first: setiap ketukan langsung disimpan di
 * perangkat (antrian IndexedDB) lalu dikirim ke server di latar belakang.
 */
export function AttendanceChecklist({ agendaId, rows, showGroup }: { agendaId: string; rows: ChecklistRow[]; showGroup: boolean }) {
  const [query, setQuery] = useState("");
  const [onlyEmpty, setOnlyEmpty] = useState(false);
  const offline = useOffline();
  const queued = useLiveQuery(() => offlineDb().outbox.where("agendaId").equals(agendaId).toArray(), [agendaId]);
  const queuedMap = useMemo(() => new Map((queued ?? []).map((q) => [q.generusId, q])), [queued]);
  const waiting = (queued ?? []).filter((q) => !q.error).length;
  const rejected = (queued ?? []).filter((q): q is OutboxItem & { error: string } => !!q.error);

  // Pilihan terakhir di perangkat ini, dipakai sampai data server menyusul. Tanpa ini tombol
  // "berkedip": saat antrian baru ditulis (sebelum aktif) dan saat antrian sudah terkirim
  // tetapi daftar dari server belum diperbarui (kembali sebentar ke status lama).
  const [local, setLocal] = useState<Record<string, Status>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const t = timers.current;
    return () => t.forEach(clearTimeout);
  }, []);
  const current = (r: ChecklistRow) => queuedMap.get(r.generusId)?.status ?? local[r.generusId] ?? r.status;
  const writable = rows.filter((r) => r.canWrite);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => (!q || r.name.toLowerCase().includes(q)) && (!onlyEmpty || !(queuedMap.get(r.generusId)?.status ?? local[r.generusId] ?? r.status)));
  }, [rows, query, onlyEmpty, queuedMap, local]);

  const groups = useMemo(() => {
    const m = new Map<string, ChecklistRow[]>();
    for (const r of visible) {
      const key = showGroup ? `${r.kelompok} · Desa ${r.desa}` : "";
      m.set(key, [...(m.get(key) ?? []), r]);
    }
    return [...m];
  }, [visible, showGroup]);

  const record = async (entries: { generusId: string; status: Status }[]) => {
    if (entries.length === 0) return;
    // Status yang terakhir diketahui dari server (lihat OutboxItem.base).
    const known = new Map(rows.map((r) => [r.generusId, local[r.generusId] ?? r.status]));
    // Tampilkan pilihan seketika; dilepas 30 detik kemudian (data server sudah menyusul).
    setLocal((prev) => ({ ...prev, ...Object.fromEntries(entries.map((e) => [e.generusId, e.status])) }));
    for (const e of entries) {
      clearTimeout(timers.current.get(e.generusId));
      timers.current.set(
        e.generusId,
        setTimeout(() => {
          timers.current.delete(e.generusId);
          setLocal((prev) => {
            const next = { ...prev };
            delete next[e.generusId];
            return next;
          });
        }, 30_000),
      );
    }
    await enqueue(entries.map((e) => ({ ...e, agendaId, mode: "set" as const, base: known.get(e.generusId) ?? null })));
    requestSync();
  };

  const markUnrecordedPresent = async () => {
    const targets = writable.filter((r) => !current(r));
    if (targets.length === 0) return;
    const ok = await confirmDialog({
      title: `Hadirkan ${targets.length} peserta yang belum diisi?`,
      description: "Semua peserta di daftar ini yang belum punya status akan dicatat Hadir. Bila ada yang keliru, ubah satu per satu.",
      confirmLabel: "Ya, hadirkan semua",
    });
    if (!ok) return;
    await record(targets.map((r) => ({ generusId: r.generusId, status: "hadir" as const })));
    notify(`${targets.length} peserta dicatat hadir.`);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari nama" aria-label="Cari nama peserta" className="max-w-xs rounded-full" />
        <label className="tap inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm">
          <input type="checkbox" checked={onlyEmpty} onChange={(e) => setOnlyEmpty(e.target.checked)} />
          Hanya yang belum diisi
        </label>
        {writable.some((r) => !current(r)) && (
          <Button type="button" variant="outline" size="sm" onClick={markUnrecordedPresent}>
            Hadirkan semua yang belum diisi
          </Button>
        )}
      </div>

      {rejected.length > 0 && (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-col gap-2">
            <span>
              {rejected.length} perubahan ditolak server: {rejected[0].error}
            </span>
            <span className="flex gap-2">
              <Button type="button" size="sm" variant="outline" onClick={async () => (await retryRejected(), requestSync(), notify("Mengirim ulang perubahan…"))}>
                Coba lagi
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={async () => {
                  const ok = await confirmDialog({
                    title: `Buang ${rejected.length} perubahan yang ditolak?`,
                    description: "Perubahan ini tidak tersimpan di server dan akan dihapus dari perangkat.",
                    confirmLabel: "Buang",
                    destructive: true,
                  });
                  if (!ok) return;
                  await discardRejected(agendaId);
                  setLocal({});
                  notify("Perubahan yang ditolak dibuang.");
                }}>
                Buang perubahan ini
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-4">
        {groups.map(([group, items]) => (
          <section key={group} className="flex flex-col gap-1">
            {group && <h3 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group}</h3>}
            <ul className="flex flex-col divide-y divide-muted rounded-2xl bg-card shadow-card">
              {items.map((r) => {
                const value = current(r);
                const q = queuedMap.get(r.generusId);
                return (
                  <li key={r.generusId} className="flex flex-wrap items-center gap-2 px-3 py-2.5 transition-colors first:rounded-t-2xl last:rounded-b-2xl hover:bg-muted/40 md:px-4">
                    <span className="min-w-0 flex-1 text-sm">
                      {r.name} <span className="text-xs text-muted-foreground">({r.gender})</span>
                      {q && (
                        <span
                          className={`ml-2 inline-block size-2 rounded-full align-middle ${q.error ? "bg-status-alpa" : "bg-status-terlambat"}`}
                          data-tip={q.error ? `Ditolak: ${q.error}` : "Tersimpan di perangkat, menunggu dikirim"}
                          aria-label={q.error ? "Ditolak server" : "Menunggu dikirim"}
                        />
                      )}
                    </span>
                    <div className="flex gap-1" role="radiogroup" aria-label={`Status ${r.name}`}>
                      {OPTIONS.map((o) => (
                        <button
                          key={o.value}
                          type="button"
                          role="radio"
                          aria-checked={value === o.value}
                          aria-label={o.label}
                          data-tip={o.label}
                          disabled={!r.canWrite}
                          onClick={() => value !== o.value && record([{ generusId: r.generusId, status: o.value }])}
                          className={`size-9 rounded-[10px] border text-[13px] font-bold transition-[color,background-color,border-color,transform] duration-150 enabled:active:scale-90 disabled:cursor-not-allowed min-[400px]:size-10 md:size-9 ${
                            value === o.value ? o.active : "border-border bg-card text-muted-foreground enabled:hover:border-ring/40 enabled:hover:bg-muted enabled:hover:text-foreground"
                          } ${!r.canWrite && value !== o.value ? "opacity-40" : ""}`}
                        >
                          {o.short}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {visible.length === 0 && <p className="text-sm text-muted-foreground">Tidak ada peserta yang cocok.</p>}
      </div>

      {writable.length > 0 && (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 flex items-center gap-2 border-t border-border bg-background/95 px-4 py-3 text-sm backdrop-blur md:bottom-0 md:mx-0 md:rounded-2xl md:border-0 md:bg-card md:shadow-card lg:bottom-4">
          <span
            className={`inline-block size-2.5 rounded-full ${waiting === 0 ? "bg-status-hadir" : offline ? "bg-status-terlambat" : "bg-status-izin animate-pulse"}`}
            aria-hidden
          />
          <span role="status" className="text-muted-foreground">
            {waiting === 0
              ? "Semua perubahan tersimpan di server"
              : offline
                ? `${waiting} perubahan tersimpan di perangkat, dikirim otomatis saat online`
                : `Mengirim ${waiting} perubahan…`}
          </span>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        H = Hadir · T = Terlambat · I = Izin · S = Sakit · A = Alpa. Ketukan langsung tersimpan, juga saat sinyal putus.
      </p>
    </div>
  );
}
