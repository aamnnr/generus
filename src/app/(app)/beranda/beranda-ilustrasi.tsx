import Link from "@/components/app-link";
import { Search, ScanLine } from "lucide-react";
import { ART_TONE, Illustration, type ArtKind } from "@/components/illustration";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { InstallPrompt } from "@/components/install-prompt";
import { initials } from "@/components/shell/nav";
import type { BerandaSummary, HeroAgenda } from "@/lib/agenda";
import type { RekapUnit } from "@/lib/capaian";
import type { PeriodListItem } from "@/lib/kurikulum";
import { APP_TIMEZONE, formatDateLong, formatDateTime, formatTime, zoneLabel } from "@/lib/time";

// Beranda merek generus (desain "Varian Ilustrasi"): sapaan, pencarian, kartu agenda
// lavender, kartu menu pastel berilustrasi, panel kanan profil + agenda mendatang.

const LEVEL = { daerah: "Daerah", desa: "Desa", kelompok: "Kelompok" } as const;

export interface MenuCard {
  href: string;
  title: string;
  kind: ArtKind;
  lines: string[];
}

export function BerandaIlustrasi({
  name,
  roleText,
  hero,
  writer,
  reader,
  summary,
  cards,
  scanTasks,
  promotion,
}: {
  name: string;
  roleText: string;
  hero: HeroAgenda | null;
  writer: boolean;
  reader: boolean;
  summary: BerandaSummary | null;
  cards: MenuCard[];
  scanTasks: { id: string; title: string; startsAt: Date; unitName: string }[];
  promotion: boolean;
}) {
  const rate = summary?.month.rate == null ? null : Math.round(summary.month.rate * 100);
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px] xl:gap-8">
      <div className="flex min-w-0 flex-col gap-5 md:gap-6">
        <header className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-sm text-muted-foreground md:hidden">Assalamu&apos;alaikum,</span>
            <h1 className="font-heading text-2xl leading-[30px] font-extrabold md:text-[32px] md:leading-10">
              <span className="hidden md:inline">Assalamu&apos;alaikum, </span>
              {name}
            </h1>
            <p className="hidden text-base text-muted-foreground md:block">Mari pantau kehadiran generus hari ini.</p>
          </div>
          <Link
            href="/lainnya"
            aria-label="Akun saya"
            className="flex size-12 shrink-0 items-center justify-center rounded-2xl font-heading font-extrabold tap xl:hidden"
            style={{ backgroundColor: ART_TONE.generus.bg, color: ART_TONE.generus.line }}
          >
            {initials(name)}
          </Link>
        </header>

        {reader && (
          <form action="/generus" role="search" className="hidden h-12 items-center gap-2.5 rounded-2xl bg-card px-4 shadow-card md:flex">
            <Search className="size-5 text-muted-foreground" aria-hidden />
            <label htmlFor="cari-beranda" className="sr-only">
              Cari generus
            </label>
            <input
              id="cari-beranda"
              type="search"
              name="q"
              placeholder="Cari generus berdasarkan nama atau kode…"
              className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
            />
          </form>
        )}

        {writer && promotion && (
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
          <section className="flex flex-col gap-3 rounded-3xl p-4 md:p-5" style={{ backgroundColor: ART_TONE.scan.bg }}>
            <div>
              <h2 className="font-heading text-lg font-extrabold">Tugas scan</h2>
              <p className="text-sm" style={{ color: ART_TONE.scan.ink }}>
                Anda ditunjuk sebagai petugas pemindai QR.
              </p>
            </div>
            <ul className="flex flex-col gap-2">
              {scanTasks.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-card p-3">
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">{t.title}</span>
                    <span className="block text-[13px] text-muted-foreground">
                      {t.unitName} · {formatDateTime(t.startsAt)}
                    </span>
                  </span>
                  <Link href={`/pindai?agenda=${t.id}`} className="tap flex h-11 items-center gap-2 rounded-full bg-primary px-4 font-bold text-primary-foreground hover:bg-primary/90">
                    <ScanLine className="size-5" aria-hidden /> Buka pemindai
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {reader && <HeroIlustrasi hero={hero} writer={writer} />}

        {cards.length > 0 && (
          <>
            <h2 className="-mb-2 font-heading text-lg font-extrabold md:sr-only">Menu</h2>
            <nav aria-label="Menu" className="grid grid-cols-2 gap-3 md:gap-[18px]">
              {cards.map((c, i) => (
                <MenuTile key={c.href + c.title} card={c} wide={i === cards.length - 1 && cards.length % 2 === 1} />
              ))}
            </nav>
          </>
        )}

        <InstallPrompt />
      </div>

      <aside className="flex flex-col gap-6 xl:pt-1">
        <div className="hidden items-center gap-3.5 xl:flex">
          <span
            className="flex size-16 shrink-0 items-center justify-center rounded-[20px] font-heading text-[22px] font-extrabold"
            style={{ backgroundColor: ART_TONE.generus.bg, color: ART_TONE.generus.line }}
            aria-hidden
          >
            {initials(name)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate font-bold">{name}</span>
            <span className="truncate text-[13px] text-muted-foreground">{roleText}</span>
            {rate !== null && (
              <>
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={rate} aria-valuemin={0} aria-valuemax={100} aria-label="Kehadiran bulan ini">
                  <span className="block h-full rounded-full bg-status-hadir" style={{ width: `${rate}%` }} />
                </span>
                <span className="text-xs text-muted-foreground">Kehadiran bulan ini {rate}%</span>
              </>
            )}
          </div>
        </div>

        {summary && (
          <section className="flex flex-col gap-4 rounded-3xl bg-card p-5 shadow-card xl:bg-transparent xl:p-0 xl:shadow-none">
            <div>
              <h2 className="font-heading text-2xl font-extrabold text-primary">Agenda mendatang</h2>
              <p className="text-[13px] text-muted-foreground">
                {new Date().toLocaleDateString("id-ID", { timeZone: APP_TIMEZONE, month: "long", year: "numeric" })}
              </p>
            </div>
            {summary.upcoming.length === 0 ? (
              <p className="text-sm text-muted-foreground">Belum ada agenda terjadwal.</p>
            ) : (
              <ol className="flex flex-col gap-4">
                {summary.upcoming.map((a) => (
                  <li key={a.id}>
                    <Link href={`/agenda/${a.id}`} className="group flex items-center gap-3.5 rounded-xl tap">
                      <span className="w-14 shrink-0 font-heading text-[38px] leading-10 font-extrabold text-[#F2C3AE] tabular-nums">
                        {a.startsAt.toLocaleDateString("id-ID", { timeZone: APP_TIMEZONE, day: "2-digit" })}
                      </span>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate font-bold group-hover:text-primary">{a.title}</span>
                        <span className="truncate text-[13px] text-muted-foreground">
                          {a.startsAt.toLocaleDateString("id-ID", { timeZone: APP_TIMEZONE, weekday: "long" })} · {formatTime(a.startsAt)} · {a.location || a.unitName}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            )}
            <Link href="/agenda" className="w-fit text-sm font-bold text-primary underline-offset-4 hover:underline">
              Lihat semua agenda →
            </Link>
          </section>
        )}
      </aside>
    </div>
  );
}

function HeroIlustrasi({ hero, writer }: { hero: HeroAgenda | null; writer: boolean }) {
  const tone = ART_TONE.agenda;
  if (!hero) {
    return (
      <section className="relative flex min-h-[180px] flex-col justify-center gap-3 overflow-hidden rounded-3xl p-5 md:px-7" style={{ backgroundColor: tone.bg }}>
        <span className="text-xs font-bold tracking-[0.08em]" style={{ color: tone.ink }}>
          AGENDA
        </span>
        <p className="max-w-[65%] font-heading text-xl font-extrabold">Belum ada agenda mendatang.</p>
        {writer && (
          <Link href="/agenda/baru" className="tap flex h-11 w-fit items-center rounded-full bg-foreground px-5 font-bold text-background hover:bg-foreground/90">
            Buat agenda →
          </Link>
        )}
        <Illustration kind="agenda" className="pointer-events-none absolute -right-2 -bottom-3 size-32 md:right-5 md:size-40" />
      </section>
    );
  }
  const pct = hero.targets ? Math.round((hero.present / hero.targets) * 100) : 0;
  const scan = hero.ongoing && (hero.canManage || hero.isScanner);
  return (
    <section className="relative flex flex-col gap-2 overflow-hidden rounded-3xl p-[18px] md:gap-2.5 md:px-7 md:py-6" style={{ backgroundColor: tone.bg }}>
      <span className="flex items-center gap-2 text-[11px] font-bold tracking-[0.08em] md:text-xs" style={{ color: tone.ink }}>
        {hero.ongoing && <span className="size-2 rounded-full bg-live" aria-hidden />}
        {hero.ongoing ? "SEDANG BERLANGSUNG" : "AGENDA BERIKUTNYA"} · {LEVEL[hero.level].toUpperCase()}
      </span>
      <h2 className="max-w-[64%] font-heading text-lg leading-[23px] font-extrabold md:max-w-[70%] md:text-2xl md:leading-[30px]">{hero.title}</h2>
      <p className="max-w-[64%] text-xs md:max-w-[70%] md:text-sm" style={{ color: tone.ink }}>
        <span className="hidden md:inline">{formatDateLong(hero.startsAt)} · </span>
        {formatTime(hero.startsAt)}–{formatTime(hero.endsAt)} {zoneLabel()}
        {hero.location ? ` · ${hero.location}` : ""}
      </p>
      {hero.ongoing ? (
        <>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="font-heading text-[28px] font-extrabold tabular-nums md:text-4xl">{hero.present.toLocaleString("id-ID")}</span>
            <span className="text-[13px] md:text-base" style={{ color: tone.ink }}>
              / {hero.targets.toLocaleString("id-ID")} tercatat hadir
            </span>
          </p>
          <span className="block h-2 w-3/5 overflow-hidden rounded-full bg-[#D9CCEA]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Kehadiran">
            <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: tone.line }} />
          </span>
        </>
      ) : (
        <p className="mt-1 flex items-baseline gap-2">
          <span className="font-heading text-[28px] font-extrabold tabular-nums md:text-4xl">{hero.targets.toLocaleString("id-ID")}</span>
          <span className="text-[13px] md:text-base" style={{ color: tone.ink }}>
            peserta sasaran
          </span>
        </p>
      )}
      <div className="relative z-10 mt-1.5 flex flex-wrap gap-2.5">
        <Link href={`/agenda/${hero.id}`} className="tap flex h-11 items-center rounded-full bg-foreground px-5 font-bold text-background hover:bg-foreground/90">
          {hero.ongoing ? "Buka presensi" : "Lihat agenda"} →
        </Link>
        {scan && (
          <Link
            href={`/pindai?agenda=${hero.id}`}
            className="tap flex h-11 items-center gap-2 rounded-full border-2 bg-transparent px-4 font-bold hover:bg-white/40"
            style={{ borderColor: tone.line, color: tone.ink }}
          >
            <ScanLine className="size-[18px]" aria-hidden /> Scan QR
          </Link>
        )}
      </div>
      <Illustration kind="agenda" className="pointer-events-none absolute -right-2 -bottom-2.5 size-[132px] md:right-[18px] md:-bottom-3.5 md:size-[170px]" />
    </section>
  );
}

function MenuTile({ card, wide }: { card: MenuCard; wide?: boolean }) {
  const tone = ART_TONE[card.kind];
  return (
    <Link
      href={card.href}
      className={`group relative flex min-h-[104px] ${wide ? "col-span-2" : ""} flex-col gap-0.5 overflow-hidden rounded-[18px] p-3.5 transition-transform duration-200 hover:-translate-y-[3px] md:min-h-[148px] md:gap-1 md:rounded-[22px] md:px-[22px] md:py-5`}
      style={{ backgroundColor: tone.bg }}
    >
      <span className="font-heading text-base font-extrabold text-foreground md:mb-1.5 md:text-xl">{card.title}</span>
      {card.lines.map((l, i) => (
        <span key={`${i}-${l}`} className={`max-w-[62%] text-xs text-[#4A4B5C] md:max-w-[68%] md:text-sm ${i > 0 ? "hidden md:block" : ""}`}>
          {l}
        </span>
      ))}
      <Illustration kind={card.kind} className="pointer-events-none absolute -right-2 -bottom-2.5 size-[76px] transition-transform duration-200 group-hover:scale-105 md:-right-1.5 md:-bottom-3.5 md:size-32" />
    </Link>
  );
}

/** Ringkasan capaian untuk kartu menu Capaian. */
export function capaianLines(period: PeriodListItem, rekap: RekapUnit | null): string[] {
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const lines = [`Periode ${period.name}`];
  if (rekap && rekap.slots > 0) lines.push(`Tuntas per generus: ${pct(rekap.tuntas, rekap.slots)}%`);
  if (rekap && rekap.deliverable > 0) lines.push(`Materi kelompok: ${rekap.delivered}/${rekap.deliverable}`);
  else lines.push(`${period.targetCount} target periode`);
  return lines;
}
