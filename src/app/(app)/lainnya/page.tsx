import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { ArrowUp, BookOpenText, ChartNoAxesColumn, FileBarChart, ChevronRight, Library, ScrollText, IdCard, KeyRound, LogOut, MapPin, Upload, UserCog, type LucideIcon } from "lucide-react";
import { logout } from "@/app/actions/auth";
import { initials } from "@/components/shell/nav";
import { MosqueSilhouette } from "@/components/shell/ornament";
import { ART_TONE, Illustration, type ArtKind } from "@/components/illustration";
import { isKliik } from "@/lib/brand";
import { canEditCurriculum, canReadGenerus, canWriteGenerus, getCurrentUser, rekapRootUnit, roleLabel } from "@/lib/auth";
import { PageLoading } from "@/components/page-loading";
import { kurikulumEnabled } from "@/lib/features";

export const metadata: Metadata = { title: "Lainnya" };

export default function LainnyaPage() {
  return (
    <>
      <h1 className="font-heading text-2xl font-bold">Lainnya</h1>
      <Suspense fallback={<PageLoading />}>
        <Menu />
      </Suspense>
    </>
  );
}

interface Item {
  href: string;
  label: string;
  icon: LucideIcon;
  tag?: string;
  /** Warna ikon per menu (merek generus). */
  art?: ArtKind;
}

async function Menu() {
  const me = await getCurrentUser({ allowPasswordChange: true });
  const writer = canWriteGenerus(me);
  const data: Item[] = writer
    ? [
        { href: "/generus/kartu", label: "Cetak kartu QR", icon: IdCard, art: "kartu" },
        { href: "/generus/kenaikan", label: "Kenaikan jenjang", icon: ArrowUp, tag: "Juli", art: "kenaikan" },
        { href: "/generus/import", label: "Import dari Excel", icon: Upload, art: "import" },
      ]
    : [];
  const modul = kurikulumEnabled();
  const kurikulum: Item[] = [
    ...(canReadGenerus(me) ? [{ href: "/laporan", label: "Laporan bulanan", icon: FileBarChart, art: "laporan" as const }] : []),
    ...(modul && canReadGenerus(me) ? [{ href: "/capaian", label: "Capaian", icon: ChartNoAxesColumn, art: "capaian" as const }] : []),
    ...(modul && rekapRootUnit(me) ? [{ href: "/capaian/rekap", label: "Rekap capaian", icon: ChartNoAxesColumn, art: "capaian" as const }] : []),
    ...(modul ? [{ href: "/kurikulum", label: "Target periode", icon: BookOpenText, art: "kurikulum" as const }] : []),
    ...(modul && canEditCurriculum(me)
      ? [
          { href: "/kurikulum/materi", label: "Pustaka materi", icon: Library, art: "kurikulum" as const },
          { href: "/kurikulum/kitab", label: "Kitab", icon: ScrollText, art: "kitab" as const },
        ]
      : []),
  ];
  const admin: Item[] = me.isSuperadmin
    ? [
        { href: "/admin/wilayah", label: "Wilayah", icon: MapPin, art: "wilayah" },
        { href: "/admin/akun", label: "Akun & peran", icon: UserCog, art: "akun" },
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <Link href="/akun/password" className="tap-card flex items-center gap-3 rounded-2xl bg-card p-4 shadow-card">
        <span
          className={`flex size-13 items-center justify-center bg-secondary text-base font-bold text-secondary-foreground ${isKliik ? "rounded-full" : "rounded-2xl font-heading font-extrabold"}`}
          style={isKliik ? undefined : { backgroundColor: ART_TONE.generus.bg, color: ART_TONE.generus.line }}
        >
          {initials(me.name)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-snug">
          <span className="font-bold">{me.name}</span>
          <span className="truncate text-[13px] text-muted-foreground">{me.email}</span>
          {me.roles.map((r) => (
            <span key={`${r.role}-${r.unitId}`} className="text-xs font-semibold text-primary">
              {roleLabel(r)} · {r.unitName}
            </span>
          ))}
        </span>
        <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
      </Link>

      {data.length > 0 && <Group title="DATA GENERUS" items={data} />}
      {kurikulum.length > 0 && <Group title={modul ? "LAPORAN & KURIKULUM" : "LAPORAN"} items={kurikulum} />}
      {admin.length > 0 && <Group title="ADMINISTRASI" items={admin} />}

      <section className="flex flex-col gap-2">
        <h2 className="px-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">AKUN</h2>
        <ul className="overflow-hidden rounded-2xl bg-card shadow-card">
          <li className="border-b border-muted">
            <Row href="/akun/password" label="Ganti password" icon={KeyRound} />
          </li>
          <li>
            <form action={logout}>
              <button type="submit" className="tap-row flex h-14 w-full items-center gap-3 px-4 font-semibold text-destructive">
                <span className="flex size-9 items-center justify-center rounded-xl bg-status-alpa-soft">
                  <LogOut className="size-5" strokeWidth={1.75} aria-hidden />
                </span>
                Keluar
              </button>
            </form>
          </li>
        </ul>
      </section>

      <div className="relative overflow-hidden rounded-2xl bg-secondary p-4 text-center text-secondary-foreground">
        {isKliik ? <MosqueSilhouette className="absolute -right-4 -bottom-3 w-36 opacity-15" /> : <Illustration kind="kitab" className="absolute -right-3 -bottom-4 size-24 opacity-40" />}
        <p lang="ar" dir="rtl" className="font-arabic text-2xl leading-[2.6rem] font-bold">
          اَلْحَمْدُ لِلّٰهِ جَزَاكُمُ اللّٰهُ خَيْرًا
        </p>
        <p className="text-[13px]">Semoga Allah Paring Aman, Selamat, Lancar, dan Barokah.</p>
      </div>
    </div>
  );
}

function Group({ title, items }: { title: string; items: Item[] }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="px-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">{title}</h2>
      <ul className="overflow-hidden rounded-2xl bg-card shadow-card">
        {items.map((i, n) => (
          <li key={i.href} className={n < items.length - 1 ? "border-b border-muted" : ""}>
            <Row {...i} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Row({ href, label, icon: Icon, tag, art }: Item) {
  const tone = art && !isKliik ? ART_TONE[art] : null;
  return (
    <Link href={href} className="tap-row group flex h-14 items-center gap-3 px-4">
      <span className="flex size-9 items-center justify-center rounded-xl bg-tile text-primary" style={tone ? { backgroundColor: tone.bg, color: tone.line } : undefined}>
        <Icon className="size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <span className="flex-1 font-medium">{label}</span>
      {tag && <span className="text-xs font-semibold text-accent-foreground">{tag}</span>}
      <ChevronRight className="size-5 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
