import { FlashToast } from "@/components/toast";
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { sql } from "drizzle-orm";
import { ArrowRight, BookOpenText, CalendarDays, ClipboardCheck, IdCard, ScanLine, Users, type LucideIcon } from "lucide-react";
import { withRls } from "@/db/rls";
import { InstallPrompt } from "@/components/install-prompt";
import { initials } from "@/components/shell/nav";
import { EightStar, MosqueSilhouette } from "@/components/shell/ornament";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getBerandaSummary, listMyScanTasks, type HeroAgenda } from "@/lib/agenda";
import { canReadGenerus, canWriteGenerus, getCurrentUser, rekapRootUnit, roleLabel } from "@/lib/auth";
import { getRekapUnits, listPublishedPeriods, pickActivePeriod, type RekapUnit } from "@/lib/capaian";
import { isPromotionSeason } from "@/lib/kenaikan-rules";
import type { PeriodListItem } from "@/lib/kurikulum";
import { dateRange } from "../kurikulum/shared";
import { formatDateLong, formatDateTime, formatTime, zoneLabel } from "@/lib/time";
import { kurikulumEnabled } from "@/lib/features";
import { isKliik } from "@/lib/brand";
import { APP_TIMEZONE } from "@/lib/time";
import { BerandaIlustrasi, capaianLines, type MenuCard } from "./beranda-ilustrasi";

export const metadata: Metadata = { title: "Beranda" };

export default function BerandaPage({ searchParams }: PageProps<"/beranda">) {
  return (
    <Suspense fallback={<BerandaSkeleton />}>
      <Beranda searchParams={searchParams} />
    </Suspense>
  );
}

const LEVEL = { daerah: "Daerah", desa: "Desa", kelompok: "Kelompok" } as const;

async function Beranda({ searchParams }: Pick<PageProps<"/beranda">, "searchParams">) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const reader = canReadGenerus(user);
  const writer = canWriteGenerus(user);
  const [scanTasks, periods, summary, counts] = await Promise.all([
    listMyScanTasks(user.claims),
    kurikulumEnabled() ? listPublishedPeriods(user.claims) : Promise.resolve([]),
    reader ? getBerandaSummary(user.claims) : Promise.resolve(null),
    reader
      ? withRls(user.claims, async (tx) => {
          // Jumlah generus aktif per jenjang (termasuk jenjang yang kosong).
          const rows = await tx.execute<{ name: string; n: number }>(sql`
            SELECT j.name, count(g.id)::int AS n
            FROM jenjang j
            LEFT JOIN generus g ON g.jenjang_id = j.id AND g.status = 'aktif'
            GROUP BY j.id, j.name, j.sort_order
            ORDER BY j.sort_order`);
          const [m] = await tx.execute<{ n: number }>(sql`SELECT count(*)::int AS n FROM generus WHERE status = 'merantau'`);
          return { total: rows.reduce((t, r) => t + r.n, 0), merantau: m?.n ?? 0, perJenjang: rows.map((r) => ({ name: r.name, n: r.n })) };
        })
      : Promise.resolve(null),
  ]);
  const hero = summary?.hero ?? null;
  const period = pickActivePeriod(periods);
  // Rekap capaian unit tertinggi user (atau kelompoknya), semua jenjang.
  const rekapUnit = rekapRootUnit(user)?.unitId ?? user.roles.find((r) => r.level === "kelompok" && r.role !== "kurikulum")?.unitId;
  const [rekap] = period && rekapUnit ? await getRekapUnits(user.claims, period.id, null, [rekapUnit]) : [];

  const tiles: { href: string; label: string; icon: LucideIcon }[] = [];
  if (writer || scanTasks.length) {
    const scanHref = hero && hero.ongoing && (hero.canManage || hero.isScanner) ? `/pindai?agenda=${hero.id}` : scanTasks[0] ? `/pindai?agenda=${scanTasks[0].id}` : "/agenda";
    tiles.push({ href: scanHref, label: "Scan QR", icon: ScanLine });
  }
  if (reader) tiles.push({ href: hero ? `/agenda/${hero.id}` : "/agenda", label: "Presensi", icon: ClipboardCheck }, { href: "/generus", label: "Generus", icon: Users });
  if (writer) tiles.push({ href: "/generus/kartu", label: "Kartu QR", icon: IdCard });
  else if (reader) tiles.push({ href: "/agenda", label: "Agenda", icon: CalendarDays });

  const flash = <FlashToast message={params.status === "password-diganti" ? "Password berhasil diganti." : null} param="status" />;

  if (!isKliik) {
    const n = (v: number) => v.toLocaleString("id-ID");
    const month = new Date().toLocaleDateString("id-ID", { timeZone: APP_TIMEZONE, month: "long", year: "numeric" });
    const rate = summary?.month.rate == null ? null : Math.round(summary.month.rate * 100);
    const cards: MenuCard[] = [];
    if (reader && summary)
      cards.push({
        href: hero ? `/agenda/${hero.id}` : "/agenda",
        title: "Presensi",
        kind: "presensi",
        lines: [`Agenda bulan ini: ${summary.month.agendas}`, `Rata-rata hadir: ${rate === null ? "—" : `${rate}%`}`, `Belum dikunci: ${summary.month.agendas - summary.month.locked}`],
      });
    if (tiles.some((t) => t.label === "Scan QR"))
      cards.push({
        href: tiles.find((t) => t.label === "Scan QR")!.href,
        title: "Scan QR",
        kind: "scan",
        lines: [scanTasks.length ? `Tugas scan: ${scanTasks.length}` : hero?.ongoing ? "Agenda sedang berlangsung" : "Pilih agenda dulu", "Kamera HP / tablet", "Tetap jalan saat sinyal putus"],
      });
    if (counts)
      cards.push({
        href: "/generus",
        title: "Generus",
        kind: "generus",
        lines: [`Aktif: ${n(counts.total)}`, `Merantau: ${n(counts.merantau)}`, ...[...counts.perJenjang].sort((a, b) => b.n - a.n).slice(0, 1).map((j) => `Terbanyak ${j.name}: ${n(j.n)}`)],
      });
    if (writer) cards.push({ href: "/generus/kartu", title: "Kartu QR", kind: "kartu", lines: ["Cetak per kelompok", "Ukuran 54 × 85,6 mm", "Terbit ulang dari detail generus"] });
    if (reader && summary)
      cards.push({ href: "/laporan", title: "Laporan", kind: "laporan", lines: [`Periode ${month}`, `Alpa 3× beruntun: ${summary.month.alpaStreak}`, "Unduh Excel"] });
    if (period && (reader || rekapRootUnit(user)))
      cards.push({ href: reader ? `/capaian?periode=${period.id}` : `/capaian/rekap?periode=${period.id}`, title: "Capaian", kind: "capaian", lines: capaianLines(period, rekap ?? null) });
    if (kurikulumEnabled())
      cards.push({
        href: period ? `/kurikulum/periode/${period.id}` : "/kurikulum",
        title: "Kurikulum",
        kind: "kurikulum",
        lines: period ? [`Target periode: ${period.targetCount}`, dateRange(period.startsOn, period.endsOn), "Materi & kitab"] : ["Target periode", "Pustaka materi", "Kitab"],
      });
    if (reader && summary)
      cards.push({
        href: "/agenda",
        title: "Agenda",
        kind: "agenda",
        lines: [`Mendatang: ${summary.upcoming.length}${summary.upcoming.length === 5 ? "+" : ""}`, hero?.ongoing ? "Berlangsung: 1" : "Tidak ada yang berlangsung", `Bulan ini: ${summary.month.agendas}`],
      });
    const primary = user.roles[0];
    return (
      <>
        {flash}
        <BerandaIlustrasi
          name={user.name}
          roleText={primary ? `${roleLabel(primary)} · ${primary.unitName}` : "Belum punya peran"}
          hero={hero}
          writer={writer}
          reader={reader}
          summary={summary}
          cards={cards}
          scanTasks={scanTasks}
          promotion={isPromotionSeason(new Date())}
        />
      </>
    );
  }

  return (
    <>
      {flash}

      <header className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="kliik-accent" aria-hidden />
          <span className="text-[13px] font-medium text-muted-foreground">Assalamu&apos;alaikum,</span>
          <h1 className="font-heading text-[28px] leading-[34px] font-semibold lg:text-[32px] lg:leading-10">{user.name}</h1>
          <div className="mt-2 flex flex-wrap gap-2">
            {user.roles.length === 0 && <span className="text-sm text-muted-foreground">Belum punya peran.</span>}
            {user.roles.map((r) => (
              <span key={`${r.role}-${r.unitId}`} className="rounded-full bg-secondary px-3 py-1 text-[13px] font-semibold text-secondary-foreground">
                {roleLabel(r)} · {r.unitName}
              </span>
            ))}
          </div>
        </div>
        <Link
          href="/lainnya"
          aria-label="Akun saya"
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary font-bold text-secondary-foreground tap hover:bg-secondary/70 lg:hidden"
        >
          {initials(user.name)}
        </Link>
      </header>

      {writer && isPromotionSeason(new Date()) && (
        <Alert>
          <AlertDescription>
            Awal tahun ajaran: periksa generus yang lulus SLTP atau selesai sekolah di{" "}
            <Link href="/generus/kenaikan" className="font-semibold underline">
              Kenaikan jenjang
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}

      {scanTasks.length > 0 && (
        <section className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-card md:p-5">
          <div>
            <h2 className="text-lg font-bold">Tugas scan</h2>
            <p className="text-sm text-muted-foreground">Anda ditunjuk sebagai petugas pemindai QR.</p>
          </div>
          <ul className="flex flex-col gap-2">
            {scanTasks.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{t.title}</span>
                  <span className="block text-[13px] text-muted-foreground">
                    {t.unitName} · {formatDateTime(t.startsAt)}
                  </span>
                </span>
                <Link href={`/pindai?agenda=${t.id}`} className="tap flex h-11 items-center gap-2 rounded-full bg-primary px-4 font-semibold text-primary-foreground hover:bg-primary/90">
                  <ScanLine className="size-5" aria-hidden /> Buka pemindai
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        {reader && (
          <div className="order-1 lg:col-span-8">
            <HeroCard hero={hero} writer={writer} />
          </div>
        )}
          {summary && (
            <section className="kliik-motif order-3 flex flex-col gap-4 rounded-2xl bg-card p-5 shadow-card lg:order-2 lg:col-span-4">
              <div className="flex items-center">
                <h2 className="flex-1 text-lg font-bold">
                  {new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" })}
                </h2>
                <Link href="/agenda?tab=selesai" className="text-sm font-semibold text-primary underline-offset-4 hover:underline">
                  Lihat agenda
                </Link>
              </div>
              <Progress
                label="Kehadiran"
                value={summary.month.rate}
                hint={`${summary.month.locked} dari ${summary.month.agendas} agenda sudah dikunci`}
              />
              <dl className="flex flex-col gap-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Agenda bulan ini</dt>
                  <dd className="font-semibold tabular-nums">{summary.month.agendas}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Alpa 3× berturut-turut</dt>
                  <dd className={`font-semibold tabular-nums ${summary.month.alpaStreak ? "text-destructive" : ""}`}>
                    {summary.month.alpaStreak} generus
                  </dd>
                </div>
              </dl>
            </section>
          )}
          {tiles.length > 0 && (
            <nav aria-label="Aksi cepat" className="order-2 grid grid-cols-4 gap-2 md:gap-3 lg:order-3 lg:col-span-12">
              {tiles.map((t) => (
                <Link
                  key={t.label}
                  href={t.href}
                  className="group tap flex flex-col items-center gap-1.5 rounded-2xl py-1 text-center md:bg-card md:py-4 md:shadow-card md:tap-card"
                >
                  <span className="flex size-14 items-center justify-center rounded-2xl bg-tile text-primary transition-[background-color,transform] duration-200 group-hover:scale-105 group-hover:bg-secondary md:size-12">
                    <t.icon className="size-6" strokeWidth={1.75} aria-hidden />
                  </span>
                  <span className="text-[13px] font-medium md:text-sm md:font-semibold">{t.label}</span>
                </Link>
              ))}
            </nav>
          )}
      </div>


      {period && <PeriodCard period={period} reader={reader} writer={writer} rekap={rekap ?? null} rekapHref={rekapRootUnit(user) ? "/capaian/rekap" : "/capaian"} />}

      {counts && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat title="Generus aktif" value={counts.total} />
          {counts.perJenjang.map((j) => (
            <Stat key={j.name} title={j.name} value={j.n} />
          ))}
        </div>
      )}

      <InstallPrompt />

      {writer && (
        <div className="kliik-motif flex items-center gap-3 rounded-2xl bg-secondary px-4 py-3.5 text-secondary-foreground">
          <EightStar className="size-7 shrink-0" />
          <p className="text-[13px] leading-5">
            Kartu QR dipakai pada pengajian desa & daerah. Kartu hilang? Terbitkan ulang dari halaman generus lalu cetak.
          </p>
        </div>
      )}
    </>
  );
}

function HeroCard({ hero, writer }: { hero: HeroAgenda | null; writer: boolean }) {
  if (!hero) {
    return (
      <section className="relative flex h-full flex-col justify-center gap-3 overflow-hidden rounded-[20px] bg-hero p-5 text-hero-foreground shadow-float md:p-7">
        <MosqueSilhouette className="absolute -right-3 bottom-0 w-56 opacity-10" />
        <span className="text-[11px] font-semibold tracking-[0.06em] text-white/80">AGENDA</span>
        <p className="text-lg font-bold">Belum ada agenda mendatang.</p>
        {writer && (
          <Link href="/agenda/baru" className="tap flex h-11 w-fit items-center gap-2 rounded-full bg-white px-5 font-bold text-hero hover:bg-white/90">
            Buat agenda <ArrowRight className="size-[18px]" aria-hidden />
          </Link>
        )}
      </section>
    );
  }
  const pct = hero.targets ? Math.round((hero.present / hero.targets) * 100) : 0;
  const scan = hero.ongoing && (hero.canManage || hero.isScanner);
  return (
    <section className="relative flex h-full flex-col gap-3 overflow-hidden rounded-[20px] bg-hero p-5 text-hero-foreground shadow-float md:p-7">
      <MosqueSilhouette className="absolute -right-4 top-2 w-48 opacity-[0.12] md:w-64" />
      <div className="flex items-center gap-2">
        {hero.ongoing && <span className="size-2 rounded-full bg-live" aria-hidden />}
        <span className="text-[11px] font-semibold tracking-[0.06em] text-white/80">
          {hero.ongoing ? "SEDANG BERLANGSUNG" : "AGENDA BERIKUTNYA"} · {LEVEL[hero.level].toUpperCase()}
        </span>
      </div>
      <div>
        <p className="text-lg leading-[26px] font-bold md:text-[22px] md:leading-[30px]">{hero.title}</p>
        <p className="text-[13px] text-white/80 md:text-sm">
          {formatDateLong(hero.startsAt)} · {formatTime(hero.startsAt)}–{formatTime(hero.endsAt)} {zoneLabel()}
          {hero.location ? ` · ${hero.location}` : ""}
        </p>
      </div>
      {hero.ongoing ? (
        <>
          <p className="flex items-baseline gap-2">
            <span className="font-heading text-[34px] leading-10 font-semibold tabular-nums">{hero.present.toLocaleString("id-ID")}</span>
            <span className="text-white/80">/ {hero.targets.toLocaleString("id-ID")} tercatat hadir</span>
          </p>
          <div className="h-1.5 overflow-hidden rounded-full bg-white/20" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Kehadiran">
            <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
          </div>
        </>
      ) : (
        <p className="flex items-baseline gap-2">
          <span className="font-heading text-[34px] leading-10 font-semibold tabular-nums">{hero.targets.toLocaleString("id-ID")}</span>
          <span className="text-white/80">peserta sasaran</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2 pt-1">
        <Link href={`/agenda/${hero.id}`} className="tap flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-white px-5 font-bold text-hero hover:bg-white/90 sm:flex-none">
          {hero.ongoing ? "Buka presensi" : "Lihat agenda"} <ArrowRight className="size-[18px]" aria-hidden />
        </Link>
        {scan && (
          <Link href={`/pindai?agenda=${hero.id}`} className="tap flex h-11 items-center gap-2 rounded-full border border-white/50 px-4 font-semibold hover:bg-white/10">
            <ScanLine className="size-[18px]" aria-hidden /> Scan QR
          </Link>
        )}
      </div>
    </section>
  );
}

function Progress({ label, value, hint }: { label: string; value: number | null; hint: string }) {
  const pct = value === null ? null : Math.round(value * 100);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="flex justify-between font-semibold">
        <span>{label}</span>
        <span className="tabular-nums">{pct === null ? "—" : `${pct}%`}</span>
      </span>
      <span className="h-2 overflow-hidden rounded-full bg-secondary">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${pct ?? 0}%` }} />
      </span>
      <span className="text-[13px] text-muted-foreground">{hint}</span>
    </div>
  );
}

function Stat({ title, value }: { title: string; value: number }) {
  return (
    <div className="kliik-motif rounded-2xl bg-card p-3 shadow-card md:p-5">
      <div className="text-xs text-muted-foreground md:text-[13px]">{title}</div>
      <div className="font-heading text-2xl font-semibold tabular-nums md:text-[30px] md:leading-[38px]">{value.toLocaleString("id-ID")}</div>
    </div>
  );
}

function BerandaSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Memuat beranda">
      <div className="h-16 w-2/3 animate-pulse rounded-xl bg-muted" />
      <div className="h-52 animate-pulse rounded-[20px] bg-muted" />
      <div className="grid grid-cols-4 gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    </div>
  );
}


function PeriodCard({
  period,
  reader,
  writer,
  rekap,
  rekapHref,
}: {
  period: PeriodListItem;
  reader: boolean;
  writer: boolean;
  rekap: RekapUnit | null;
  rekapHref: string;
}) {
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  return (
    <section className="kliik-motif flex flex-wrap items-center gap-4 rounded-2xl bg-card p-4 shadow-card md:p-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-tile text-primary">
        <BookOpenText className="size-6" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="flex min-w-0 flex-[1_1_200px] flex-col">
        <h2 className="text-lg font-bold">Target Periode {period.name}</h2>
        <p className="text-[13px] text-muted-foreground">
          {dateRange(period.startsOn, period.endsOn)} · {period.targetCount} target dari Tim Kurikulum PPG
        </p>
      </div>
      {rekap && rekap.slots + rekap.deliverable > 0 && (
        <Link href={`${rekapHref}?periode=${period.id}`} className="tap grid w-full grid-cols-2 gap-3 rounded-xl bg-background p-3 hover:bg-muted">
          <span className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Capaian per generus</span>
            <span className="text-xl leading-none font-bold tabular-nums">{pct(rekap.tuntas, rekap.slots)}%</span>
            <span className="flex h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="bg-status-hadir" style={{ width: `${pct(rekap.tuntas, rekap.slots)}%` }} />
            </span>
          </span>
          <span className="flex flex-col gap-1.5">
            <span className="text-xs text-muted-foreground">Materi kelompok disampaikan</span>
            <span className="text-xl leading-none font-bold tabular-nums">{pct(rekap.delivered, rekap.deliverable)}%</span>
            <span className="flex h-1.5 overflow-hidden rounded-full bg-muted">
              <span className="bg-status-hadir" style={{ width: `${pct(rekap.delivered, rekap.deliverable)}%` }} />
            </span>
          </span>
        </Link>
      )}
      <div className="flex w-full gap-2 sm:w-auto">
        <Link href={`/kurikulum/periode/${period.id}`} className="flex h-11 flex-1 items-center justify-center rounded-full border border-border px-4 text-sm font-semibold tap hover:bg-muted sm:flex-none">
          Lihat target
        </Link>
        {reader && (
          <Link href={`/capaian?periode=${period.id}`} className="flex h-11 flex-1 items-center justify-center rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground tap hover:bg-primary/90 sm:flex-none">
            {writer ? "Isi capaian" : "Lihat capaian"}
          </Link>
        )}
      </div>
    </section>
  );
}
