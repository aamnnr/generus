import type { CSSProperties } from "react";
import { brand, isKliik } from "@/lib/brand";
import { FitName } from "./fit-name";

// Kartu identitas generus: ukuran KTP berdiri (54 × 85,6 mm), untuk lanyard.
// Gaya ada di globals.css (.idc-*) memakai satuan mm agar cetak presisi.

export interface IdCardData {
  id: string;
  name: string;
  gender: "L" | "P";
  kelompok: string;
  desa: string;
  daerah: string;
  jenjang: string;
  token: string;
  /** SVG QR berisi qrPayload(token). */
  svg: string;
}

/** Token dikelompokkan 4-4 agar mudah dibaca bila perlu diketik manual. */
const groupToken = (t: string) => t.match(/.{1,4}/g)?.join(" ") ?? t;

/** Warna kartu per jenjang (merek generus): [latar kepala, warna utama]. */
function jenjangTone(j: string): [string, string] {
  const s = j.toLowerCase();
  if (/pra\s*remaja/.test(s)) return ["#DDF1EA", "#1F7A63"];
  if (/remaja/.test(s)) return ["#DEE3F3", "#34407A"];
  if (/cabe|caberawit|paud|\btk\b|\bsd\b/.test(s)) return ["#FDF1CF", "#A8741A"];
  if (/nikah|dewasa|mandiri/.test(s)) return ["#FBE7EF", "#9C3D66"];
  return ["#F6DEDC", "#A63A34"];
}

export function IdCard({ c }: { c: IdCardData }) {
  const [bg, line] = jenjangTone(c.jenjang);
  const style = isKliik ? undefined : ({ "--idc-bg": bg, "--idc-line": line } as CSSProperties);
  return (
    <article className="idc" aria-label={`Kartu ${c.name}`} style={style}>
      <header className="idc-top">
        <span className="idc-slot" aria-hidden />
        <svg className="idc-star" viewBox="0 0 24 24" aria-hidden fill="none" stroke="currentColor" strokeWidth={1}>
          <path d="M12 2l2.6 3.7L19 5l-.7 4.4L22 12l-3.7 2.6L19 19l-4.4-.7L12 22l-2.6-3.7L5 19l.7-4.4L2 12l3.7-2.6L5 5l4.4.7z" />
        </svg>
        <div className="idc-brand">
          {isKliik ? (
            // eslint-disable-next-line @next/next/no-img-element -- SVG statis; juga digambar ulang oleh unduh PNG
            <img src="/brand/kliik-jm-wordmark-putih.svg" alt={brand.name} className="idc-mark" />
          ) : (
            // Ubin centang berwarna jenjang; warna ditulis langsung agar ikut terbawa saat unduh PNG.
            <svg viewBox="0 0 24 24" className="idc-mark" aria-hidden>
              <rect width="24" height="24" rx="7" fill={line} />
              <path d="M6 12.5l4 4L18 8" fill="none" stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
          <span className="idc-brand-text">
            {/* KLIIK JM: nama sudah ada di wordmark, cukup daerah di bawahnya. */}
            {!isKliik && <span className="idc-app">KARTU GENERUS</span>}
            <span className="idc-daerah">{/^daerah\b/i.test(c.daerah) ? c.daerah : `Daerah ${c.daerah}`}</span>
          </span>
        </div>
      </header>

      <div className="idc-body">
        {/* Selalu disediakan 2 baris agar semua kartu sama letaknya dan bagian bawah tidak terdorong. */}
        <div className="idc-name-box">
          <FitName name={c.name} />
        </div>
        <div className="idc-meta">
          Kelompok {c.kelompok} · Desa {c.desa}
        </div>
        <span className="idc-pill">
          {c.jenjang} · {c.gender === "L" ? "Putra" : "Putri"}
        </span>
        <div className="idc-qr" dangerouslySetInnerHTML={{ __html: c.svg }} />
        <div className="idc-token">{groupToken(c.token)}</div>
      </div>

      <footer className="idc-foot">Tunjukkan kartu ini saat presensi pengajian</footer>
    </article>
  );
}
