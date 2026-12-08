"use client";

import Link from "@/components/app-link";
import { usePathname } from "next/navigation";
import { BookOpen, BookOpenText, CalendarDays, ChartNoAxesColumn, FileBarChart, FileChartColumn, House, IdCard, LayoutGrid, LogOut, Map, MapPin, Trophy, UserCog, Users, type LucideIcon } from "lucide-react";
import { logout } from "@/app/actions/auth";
import type { NavIcon, NavItem, ShellNav } from "./nav";
import { brand, isKliik } from "@/lib/brand";
import { BrandMark } from "./ornament";

const ICONS: Record<NavIcon, LucideIcon> = {
  kurikulum: BookOpenText,
  capaian: ChartNoAxesColumn,
  laporan: FileBarChart,
  home: House,
  agenda: CalendarDays,
  generus: Users,
  kartu: IdCard,
  wilayah: MapPin,
  akun: UserCog,
  lainnya: LayoutGrid,
};

/** Ikon merek generus (desain ilustrasi): satu set garis yang sama dengan rancangan. */
const RAIL_ICONS: Record<NavIcon, LucideIcon> = {
  ...ICONS,
  kurikulum: BookOpen,
  capaian: Trophy,
  laporan: FileChartColumn,
  wilayah: Map,
};

/** Item aktif = href terpanjang yang menjadi awalan path saat ini. */
function useActiveHref(items: NavItem[]) {
  const path = usePathname();
  return items
    .filter((i) => path === i.href || path.startsWith(`${i.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** Menu samping desktop (≥ 1024 px). */
export function Sidebar({ nav }: { nav: ShellNav }) {
  const active = useActiveHref([...nav.main, ...nav.admin]);
  if (!isKliik) return <RailSidebar nav={nav} active={active} />;
  const link = (item: NavItem) => {
    const Icon = ICONS[item.icon];
    const on = item.href === active;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={on ? "page" : undefined}
        className={`tap flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] ${
          on ? "bg-secondary font-bold text-secondary-foreground" : "font-medium text-foreground hover:bg-secondary/60"
        }`}
      >
        <Icon className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        {item.label}
      </Link>
    );
  };

  return (
    <aside style={{ viewTransitionName: "app-sidebar" }} className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-1 border-r border-sidebar-border bg-sidebar px-4 py-6 lg:flex print:hidden">
      <Link href="/beranda" className="mb-5 flex items-center gap-2.5 px-2" aria-label={`${brand.name} — Beranda`}>
        {isKliik ? (
          // eslint-disable-next-line @next/next/no-img-element -- SVG statis
          <img src="/brand/kliik-jm-wordmark.svg" alt="" className="h-9 w-auto" />
        ) : (
          <>
            <BrandMark />
            <span className="font-heading text-[22px] font-semibold">{brand.name}</span>
          </>
        )}
      </Link>
      <nav aria-label="Navigasi utama" className="flex flex-col gap-0.5">
        {nav.main.map(link)}
      </nav>
      {nav.admin.length > 0 && (
        <>
          <div className="mx-2 my-3 h-px bg-sidebar-border" />
          <div className="px-3 pb-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">ADMINISTRASI</div>
          <nav aria-label="Administrasi" className="flex flex-col gap-0.5">
            {nav.admin.map(link)}
          </nav>
        </>
      )}
      <div className="mt-auto flex items-center gap-3 rounded-2xl bg-card p-3 shadow-card">
        <Link href="/akun/password" className="-m-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl p-1 hover:bg-muted" aria-label="Akun saya">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground">
            {nav.user.initials}
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-semibold">{nav.user.name}</span>
            <span className="truncate text-xs text-muted-foreground">{nav.user.role}</span>
          </span>
        </Link>
        <form action={logout}>
          <button type="submit" aria-label="Keluar" className="flex size-10 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground">
            <LogOut className="size-5" strokeWidth={1.75} aria-hidden />
          </button>
        </form>
      </div>
    </aside>
  );
}

/** Merek generus: rel ikon sempit, ikon di atas label, item aktif terakota + garis kanan. */
function RailSidebar({ nav, active }: { nav: ShellNav; active: string | undefined }) {
  const link = (item: NavItem) => {
    const Icon = RAIL_ICONS[item.icon];
    const on = item.href === active;
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={on ? "page" : undefined}
        className={`tap flex flex-col items-center gap-1 border-r-[3px] px-1 py-2.5 text-center text-[12.5px] leading-4 ${
          on ? "border-primary font-bold text-primary" : "border-transparent font-semibold text-muted-foreground hover:text-foreground"
        }`}
      >
        <Icon className="size-6 shrink-0" strokeWidth={1.9} aria-hidden />
        {item.label}
      </Link>
    );
  };
  return (
    <aside style={{ viewTransitionName: "app-sidebar" }} className="sticky top-0 hidden h-dvh w-28 shrink-0 flex-col gap-0.5 overflow-y-auto bg-sidebar py-6 lg:flex print:hidden">
      <Link href="/beranda" className="mx-auto mb-5" aria-label={`${brand.name} — Beranda`}>
        <BrandMark className="size-12" />
      </Link>
      <nav aria-label="Navigasi utama" className="flex flex-col gap-0.5">
        {nav.main.map(link)}
      </nav>
      {nav.admin.length > 0 && (
        <>
          <div className="mx-5 my-2 h-px bg-sidebar-border" />
          <nav aria-label="Administrasi" className="flex flex-col gap-0.5">
            {nav.admin.map(link)}
          </nav>
        </>
      )}
      <div className="mt-auto flex flex-col items-center gap-2 pt-4">
        <Link
          href="/akun/password"
          aria-label={`Akun saya: ${nav.user.name}`}
          data-tip={nav.user.name}
          className="tap flex size-12 items-center justify-center rounded-2xl bg-status-izin-soft font-heading text-base font-extrabold text-status-izin"
        >
          {nav.user.initials}
        </Link>
        <form action={logout}>
          <button type="submit" aria-label="Keluar" data-tip="Keluar" className="flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground">
            <LogOut className="size-5" strokeWidth={1.9} aria-hidden />
          </button>
        </form>
      </div>
    </aside>
  );
}

/** Tab bawah HP & tablet (< 1024 px). */
export function BottomNav({ nav }: { nav: ShellNav }) {
  const active = useActiveHref(nav.tabs);
  if (!isKliik) {
    return (
      <nav
        aria-label="Navigasi utama"
        style={{ viewTransitionName: "app-tabs" }}
        className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+12px)] z-40 mx-auto max-w-xl rounded-3xl bg-card shadow-[var(--app-shadow-nav)] lg:hidden print:hidden"
      >
        <div className="grid h-[68px] px-1.5" style={{ gridTemplateColumns: `repeat(${nav.tabs.length}, minmax(0, 1fr))` }}>
          {nav.tabs.map((item) => {
            const Icon = RAIL_ICONS[item.icon];
            const on = item.href === active;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`tap flex flex-col items-center justify-center gap-1 text-[11.5px] ${on ? "font-bold text-primary" : "font-semibold text-muted-foreground hover:text-foreground"}`}
              >
                <span className={`flex h-7 w-12 items-center justify-center rounded-full ${on ? "bg-secondary" : ""}`}>
                  <Icon className="size-[22px]" strokeWidth={1.9} aria-hidden />
                </span>
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    );
  }
  return (
    <nav
      aria-label="Navigasi utama"
      style={{ viewTransitionName: "app-tabs" }}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[var(--app-shadow-nav)] backdrop-blur lg:hidden print:hidden"
    >
      <div className="mx-auto grid h-16 max-w-xl" style={{ gridTemplateColumns: `repeat(${nav.tabs.length}, minmax(0, 1fr))` }}>
        {nav.tabs.map((item) => {
          const Icon = ICONS[item.icon];
          const on = item.href === active;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={on ? "page" : undefined}
              className={`tap relative flex flex-col items-center justify-center gap-0.5 text-xs ${on ? "font-bold text-primary" : "font-medium text-muted-foreground hover:text-foreground"}`}
            >
              {on && <span className="absolute top-0 h-[3px] w-8 rounded-b bg-primary" aria-hidden />}
              <Icon className="size-6" strokeWidth={1.75} fill={on ? "var(--secondary)" : "none"} aria-hidden />
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
