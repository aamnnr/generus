import Dexie, { type EntityTable } from "dexie";

// Antrian presensi di perangkat (IndexedDB). Setiap ketukan status disimpan
// di sini dulu, lalu dikirim ke server; aman saat sinyal putus atau halaman
// ditutup. Kunci = agenda + generus, jadi ketukan terakhir menimpa yang lama
// dan pengiriman ulang idempoten (server melakukan upsert).

export type AttendanceStatus = "hadir" | "terlambat" | "izin" | "sakit" | "alpa";
/** set = checklist (menimpa di server), scan/search = pemindai (catatan pertama menang). */
export type OutboxMode = "set" | "scan" | "search";

export interface OutboxItem {
  key: string; // `${agendaId}:${generusId}`
  agendaId: string;
  generusId: string;
  status: AttendanceStatus;
  mode?: OutboxMode;
  /**
   * Khusus "set": status di server yang dilihat perangkat saat pertama mengetuk
   * (null = belum tercatat). Server hanya menimpa bila status di sana masih sama,
   * sehingga ketukan offline yang lama tidak menimpa perubahan petugas lain.
   * Tidak ada (undefined) pada data antrian lama: server menimpa tanpa cek.
   */
  base?: AttendanceStatus | null;
  /** ms epoch; dipakai untuk tidak menghapus ketukan yang lebih baru dari yang terkirim. */
  updatedAt: number;
  attempts: number;
  /** Ditolak server (mis. di luar akses / batas waktu lewat); tidak dicoba ulang otomatis. */
  error?: string;
}

/** Peserta agenda yang diunduh pemindai. tokenHash = SHA-256 isi QR (bukan token). */
export interface RosterItem {
  agendaId: string;
  generusId: string;
  name: string;
  gender: "L" | "P";
  kelompok: string;
  desa: string;
  tokenHash: string | null;
  /** Status dari server saat diunduh. Status terbaru = antrian ?? status ini. */
  status: AttendanceStatus | null;
  /** Kapan status itu tercatat (ISO). Dari server, atau diisi perangkat saat scan pertama. Kosong di data lama. */
  recordedAt?: string | null;
}

export interface ScanAgenda {
  id: string;
  title: string;
  unitName: string;
  level: "daerah" | "desa" | "kelompok";
  startsAt: string;
  endsAt: string;
  lateAfter: string;
  lockedAt: string | null;
  cancelledAt: string | null;
  downloadedAt: number;
}

class OfflineDb extends Dexie {
  outbox!: EntityTable<OutboxItem, "key">;
  roster!: Dexie.Table<RosterItem, [string, string]>;
  scanAgendas!: EntityTable<ScanAgenda, "id">;
  constructor(name = "generus") {
    super(name);
    this.version(1).stores({ outbox: "key, agendaId, updatedAt" });
    this.version(2).stores({
      outbox: "key, agendaId, updatedAt",
      roster: "[agendaId+generusId], agendaId, [agendaId+tokenHash]",
      scanAgendas: "id",
    });
  }
}

let db: OfflineDb | undefined;
export function offlineDb(): OfflineDb {
  db ??= new OfflineDb();
  return db;
}

export const outboxKey = (agendaId: string, generusId: string) => `${agendaId}:${generusId}`;

export async function enqueue(
  entries: { agendaId: string; generusId: string; status: AttendanceStatus; mode?: OutboxMode; base?: AttendanceStatus | null }[],
) {
  const now = Date.now();
  const table = offlineDb().outbox;
  await table.db.transaction("rw", table, async () => {
    const keys = entries.map((e) => outboxKey(e.agendaId, e.generusId));
    const existing = await table.bulkGet(keys);
    await table.bulkPut(
      entries.map((e, i) => {
        const prev = existing[i];
        // Ketukan ulang sebelum terkirim: pertahankan status dasar dari ketukan pertama.
        const base = prev && prev.base !== undefined ? prev.base : e.base;
        return { ...e, ...(base !== undefined && { base }), key: keys[i], updatedAt: now, attempts: 0 };
      }),
    );
  });
}

export type Sender = (input: {
  agendaId: string;
  entries: { generusId: string; status: AttendanceStatus; mode: OutboxMode; base?: AttendanceStatus | null }[];
}) => Promise<{
  error?: string;
  saved?: number;
  rejected?: string[];
  rejectedReason?: string;
  /** Sudah diubah orang lain sejak perangkat ini melihatnya; `status` = status di server sekarang. */
  conflicts?: { generusId: string; status: AttendanceStatus | null }[];
}>;

export interface FlushResult {
  sent: number;
  rejected: number;
  /** true bila pengiriman gagal karena jaringan (akan dicoba lagi). */
  offline: boolean;
}

let flushing: Promise<FlushResult> | null = null;

/**
 * Kirim semua item yang menunggu, per agenda. Hanya satu flush berjalan pada
 * satu waktu; pemanggil berikutnya menunggu flush yang sama.
 */
export function flush(send: Sender): Promise<FlushResult> {
  flushing ??= doFlush(send).finally(() => {
    flushing = null;
  });
  return flushing;
}

const BATCH = 500;

async function doFlush(send: Sender): Promise<FlushResult> {
  const table = offlineDb().outbox;
  const pending = (await table.toArray()).filter((i) => !i.error);
  const byAgenda = new Map<string, OutboxItem[]>();
  for (const i of pending) byAgenda.set(i.agendaId, [...(byAgenda.get(i.agendaId) ?? []), i]);

  const result: FlushResult = { sent: 0, rejected: 0, offline: false };
  for (const [agendaId, items] of byAgenda) {
    for (let i = 0; i < items.length; i += BATCH) {
      const batch = items.slice(i, i + BATCH);
      let res: Awaited<ReturnType<Sender>>;
      try {
        res = await send({
          agendaId,
          entries: batch.map((b) => ({
            generusId: b.generusId,
            status: b.status,
            mode: b.mode ?? "set",
            ...(b.base !== undefined && { base: b.base }),
          })),
        });
        // Hanya respons yang jelas (saved berupa angka, atau error dari server) yang
        // dianggap final. Respons lain diperlakukan seperti gagal jaringan.
        if (!res || (typeof res.saved !== "number" && typeof res.error !== "string")) throw new Error("Respons tidak dikenal");
      } catch {
        // Jaringan putus / server tidak terjangkau: biarkan di antrian.
        await table.bulkPut(batch.map((b) => ({ ...b, attempts: b.attempts + 1 })));
        result.offline = true;
        return result;
      }
      // Server menolak per baris: hanya baris itu yang ditandai, sisanya dianggap terkirim.
      const rejectedIds = new Set(res.error ? batch.map((b) => b.generusId) : (res.rejected ?? []));
      const reason = res.error ?? res.rejectedReason ?? "Ditolak server";
      const conflicts = new Map(res.error ? [] : (res.conflicts ?? []).map((c) => [c.generusId, c.status] as const));
      await table.db.transaction("rw", table, async () => {
        for (const b of batch) {
          const latest = await table.get(b.key);
          if (!latest) continue;
          if (latest.updatedAt !== b.updatedAt) {
            // Ada ketukan baru selama pengiriman; kirim di putaran berikut. Bila yang lama sudah
            // tersimpan, status server kini = status itu, jadi jadikan dasar ketukan baru.
            const stored = !rejectedIds.has(b.generusId) && !conflicts.has(b.generusId);
            if (stored && b.mode !== "scan" && b.mode !== "search" && latest.base !== undefined) {
              await table.put({ ...latest, base: b.status });
            }
            continue;
          }
          if (rejectedIds.has(b.generusId)) await table.put({ ...latest, attempts: latest.attempts + 1, error: reason });
          else if (conflicts.has(b.generusId)) {
            // "Coba lagi" menimpa status server yang sekarang (sudah dilihat pengguna).
            const now = conflicts.get(b.generusId) ?? null;
            await table.put({
              ...latest,
              base: now,
              attempts: latest.attempts + 1,
              error: `Sudah diubah petugas lain menjadi ${now ?? "kosong"}. Pilih "Coba lagi" untuk tetap memakai pilihan Anda.`,
            });
          } else await table.delete(b.key);
        }
      });
      result.rejected += rejectedIds.size + conflicts.size;
      result.sent += batch.length - rejectedIds.size - conflicts.size;
    }
  }
  return result;
}

/** Hapus item yang ditolak server (pengguna memilih membuangnya). */
export async function discardRejected(agendaId?: string) {
  const table = offlineDb().outbox;
  const rejected = (await table.toArray()).filter((i) => i.error && (!agendaId || i.agendaId === agendaId));
  await table.bulkDelete(rejected.map((i) => i.key));
}

/** Coba lagi item yang ditolak (mis. setelah admin memperpanjang batas waktu). */
export async function retryRejected() {
  const table = offlineDb().outbox;
  const rejected = (await table.toArray()).filter((i) => i.error);
  await table.bulkPut(rejected.map((i) => ({ ...i, error: undefined, attempts: 0 })));
}

/** Simpan daftar peserta hasil unduhan, menggantikan unduhan sebelumnya untuk agenda itu. */
export async function saveRoster(agenda: Omit<ScanAgenda, "downloadedAt">, rows: Omit<RosterItem, "agendaId">[]) {
  const db = offlineDb();
  await db.transaction("rw", db.roster, db.scanAgendas, async () => {
    await db.roster.where("agendaId").equals(agenda.id).delete();
    await db.roster.bulkPut(rows.map((r) => ({ ...r, agendaId: agenda.id })));
    await db.scanAgendas.put({ ...agenda, downloadedAt: Date.now() });
  });
}
