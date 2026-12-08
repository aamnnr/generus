import Link from "@/components/app-link";
import { ChevronLeft } from "lucide-react";
import { MosqueSilhouette } from "@/components/shell/ornament";
import { ART_TONE, Illustration, type ArtKind } from "@/components/illustration";
import { isKliik } from "@/lib/brand";

// Pola halaman bersama (DESIGN.md §7): tautan kembali, judul + aksi, keadaan kosong.

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="-my-2 -ml-2 flex h-11 w-fit items-center gap-1 rounded-xl pr-3 pl-1 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground print:hidden"
    >
      <ChevronLeft className="size-5" aria-hidden />
      {children}
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  badges,
  actions,
  art,
  lead,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  /** Ilustrasi menu untuk kartu judul pastel (merek generus). */
  art?: ArtKind;
  /** Elemen di kiri judul (mis. avatar), hanya pada kartu judul pastel. */
  lead?: React.ReactNode;
}) {
  if (art && !isKliik) {
    const tone = ART_TONE[art];
    return (
      <header
        className="relative flex min-h-[132px] flex-col justify-center gap-2 overflow-hidden rounded-[26px] px-5 py-5 md:px-8 md:py-7 print:hidden"
        style={{ backgroundColor: tone.bg, color: tone.ink }}
      >
        <div className="relative z-10 flex max-w-[calc(100%-6rem)] items-center gap-4 md:max-w-[calc(100%-12rem)]">
          {lead}
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-[26px] leading-8 font-extrabold text-foreground md:text-[30px] md:leading-[38px]">{title}</h1>
              {badges}
            </div>
            {description && <div className="text-sm leading-[22px] md:text-[15px]">{description}</div>}
          </div>
        </div>
        {actions && <div className="relative z-10 mt-2 flex flex-wrap gap-2">{actions}</div>}
        <Illustration kind={art} className="pointer-events-none absolute -right-3 -bottom-4 size-28 md:right-8 md:size-40" />
      </header>
    );
  }
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 print:hidden">
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        {/* Aksen garis navy–cyan di atas judul (hanya merek KLIIK JM, lihat globals.css). */}
        <span className="kliik-accent" aria-hidden />
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl leading-8 font-bold md:text-[26px] md:leading-[34px]">{title}</h1>
          {badges}
        </div>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description, action, art = "agenda" }: { title: string; description?: string; action?: React.ReactNode; art?: ArtKind }) {
  return (
    <div className="kliik-motif flex flex-col items-center gap-2 rounded-2xl bg-card px-6 py-10 text-center shadow-card">
      {isKliik ? <MosqueSilhouette className="w-24 text-brass opacity-40" /> : <Illustration kind={art} className="size-24 opacity-80" />}
      <p className="text-lg font-bold">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted-foreground">{description}</p>}
      {action}
    </div>
  );
}

/** Badge pil kecil: aksen (tingkat), sukses, bahaya, netral. */
export function Pill({ tone = "accent", children }: { tone?: "accent" | "ok" | "danger" | "muted"; children: React.ReactNode }) {
  const cls = {
    accent: "bg-accent text-accent-foreground",
    ok: "bg-status-hadir-soft text-status-hadir",
    danger: "bg-status-alpa-soft text-status-alpa",
    muted: "bg-muted text-muted-foreground",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}
