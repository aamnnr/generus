// Ilustrasi garis per menu (desain "Varian Ilustrasi", merek generus). Selalu dekoratif.
// Grid 120 × 120, garis 3 px, isian lembut dari warna garis. Warna per menu di ART_TONE.

export type ArtKind =
  | "presensi"
  | "scan"
  | "generus"
  | "kartu"
  | "laporan"
  | "agenda"
  | "wilayah"
  | "akun"
  | "kurikulum"
  | "capaian"
  | "kitab"
  | "import"
  | "kenaikan";

/** Warna latar kartu (bg) & garis ilustrasi (line) per menu. `ink` = teks di atas bg. */
export const ART_TONE: Record<ArtKind, { bg: string; line: string; ink: string }> = {
  presensi: { bg: "#DDF1EA", line: "#1F7A63", ink: "#1F4F43" },
  scan: { bg: "#FCE3D8", line: "#B4441F", ink: "#6B2E18" },
  generus: { bg: "#DEE3F3", line: "#34407A", ink: "#2B3566" },
  kartu: { bg: "#F6DEDC", line: "#A63A34", ink: "#5A2C28" },
  laporan: { bg: "#E7E4DF", line: "#45454F", ink: "#3A3B45" },
  agenda: { bg: "#ECE3F5", line: "#6B4C9A", ink: "#4E3577" },
  wilayah: { bg: "#FBE7EF", line: "#9C3D66", ink: "#5E2A41" },
  akun: { bg: "#E3EEF2", line: "#2E6A80", ink: "#24485A" },
  kurikulum: { bg: "#EAF0DC", line: "#4F6B1F", ink: "#3D4A26" },
  capaian: { bg: "#FDF1CF", line: "#A8741A", ink: "#5B4A2A" },
  kitab: { bg: "#EAF0DC", line: "#4F6B1F", ink: "#3D4A26" },
  import: { bg: "#E7E4DF", line: "#45454F", ink: "#3A3B45" },
  kenaikan: { bg: "#DDF1EA", line: "#1F7A63", ink: "#1F4F43" },
};

const TINT = { fill: "currentColor", fillOpacity: 0.14 } as const;
const WHITE = { fill: "#ffffff" } as const;
const SOLID = { fill: "currentColor", stroke: "none" } as const;

function Art({ kind }: { kind: ArtKind }) {
  switch (kind) {
    case "presensi":
      return (
        <>
          <rect x="26" y="20" width="68" height="88" rx="10" {...TINT} />
          <rect x="44" y="12" width="32" height="16" rx="6" {...WHITE} />
          <path d="M38 50l6 6 11-12M64 50h18M38 74l6 6 11-12M64 74h18M40 96h40" />
        </>
      );
    case "scan":
      return (
        <>
          <rect x="32" y="8" width="56" height="104" rx="12" {...TINT} />
          <path d="M52 18h16" />
          <circle cx="60" cy="100" r="3" />
          <rect x="42" y="30" width="36" height="52" rx="6" {...WHITE} />
          <rect x="47" y="36" width="10" height="10" rx="2" />
          <rect x="63" y="36" width="10" height="10" rx="2" />
          <rect x="47" y="52" width="10" height="10" rx="2" />
          <rect x="64" y="53" width="4" height="4" {...SOLID} />
          <rect x="69" y="58" width="4" height="4" {...SOLID} />
          <path d="M46 72h28" strokeWidth={4} />
        </>
      );
    case "generus":
      return (
        <>
          <circle cx="28" cy="52" r="10" {...WHITE} />
          <path d="M8 100v-3c0-11 9-19 20-19 5 0 9 1 12 4" />
          <circle cx="92" cy="52" r="10" {...WHITE} />
          <path d="M112 100v-3c0-11-9-19-20-19-5 0-9 1-12 4" />
          <path d="M32 104v-6c0-15 12-26 28-26s28 11 28 26v6z" {...WHITE} />
          <path d="M32 104v-6c0-15 12-26 28-26s28 11 28 26v6z" {...TINT} />
          <circle cx="60" cy="42" r="14" {...WHITE} />
        </>
      );
    case "kartu":
      return (
        <>
          <path d="M50 28V14h20v14" />
          <rect x="14" y="28" width="92" height="68" rx="10" {...TINT} />
          <rect x="50" y="34" width="20" height="5" rx="2.5" />
          <rect x="24" y="50" width="30" height="34" rx="6" {...WHITE} />
          <circle cx="39" cy="62" r="5" />
          <path d="M31 78c1-5 4-8 8-8s7 3 8 8" />
          <rect x="64" y="50" width="32" height="32" rx="4" {...WHITE} />
          <rect x="69" y="55" width="8" height="8" {...SOLID} />
          <rect x="83" y="55" width="8" height="8" {...SOLID} />
          <rect x="69" y="69" width="8" height="8" {...SOLID} />
          <rect x="84" y="70" width="5" height="5" {...SOLID} />
          <path d="M64 90h20" />
        </>
      );
    case "laporan":
      return (
        <>
          <path d="M30 12h42l18 18v78H30z" {...TINT} />
          <path d="M72 12v18h18M40 30h18M40 40h28" />
          <rect x="40" y="72" width="8" height="22" rx="2" {...SOLID} />
          <rect x="52" y="60" width="8" height="34" rx="2" {...SOLID} />
          <rect x="64" y="66" width="8" height="28" rx="2" {...SOLID} />
          <rect x="76" y="52" width="8" height="42" rx="2" {...SOLID} />
        </>
      );
    case "agenda":
      return (
        <>
          <rect x="12" y="22" width="76" height="72" rx="10" {...TINT} />
          <path d="M12 42h76M32 14v16M68 14v16" />
          {[
            [24, 52],
            [40, 52],
            [56, 52],
            [24, 68],
            [40, 68],
          ].map(([x, y]) => (
            <rect key={`${x}-${y}`} x={x} y={y} width="8" height="8" rx="2" {...SOLID} />
          ))}
          <circle cx="86" cy="86" r="20" {...WHITE} />
          <path d="M86 75v11l7 5" />
        </>
      );
    case "wilayah":
      return (
        <>
          <path d="M10 38l28-10 34 10 28-10v68l-28 10-34-10-28 10z" {...TINT} />
          <path d="M38 28v68M72 38v68" />
          <path d="M88 56c0 13-16 26-16 26S56 69 56 56a16 16 0 0 1 32 0z" {...WHITE} />
          <circle cx="72" cy="56" r="5" />
        </>
      );
    case "akun":
      return (
        <>
          <path d="M18 104v-4c0-18 14-30 32-30s32 12 32 30v4z" {...TINT} />
          <circle cx="50" cy="40" r="16" {...WHITE} />
          <path d="M92 62l16 6v12c0 10-7 17-16 21-9-4-16-11-16-21V68z" {...WHITE} />
          <path d="M85 81l5 5 9-10" />
        </>
      );
    case "kurikulum":
      return (
        <>
          <path d="M60 32c-12-8-30-10-46-8v68c16-2 34 0 46 8 12-8 30-10 46-8V24c-16-2-34 0-46 8z" {...TINT} />
          <path d="M60 32v68M26 44h20M26 56h20M26 68h14M74 44h20M74 56h20M74 68h14" />
        </>
      );
    case "capaian":
      return (
        <>
          <path d="M42 16h36v26a18 18 0 0 1-36 0z" {...TINT} />
          <path d="M42 24H32a10 10 0 0 0 11 16M78 24h10a10 10 0 0 1-11 16M60 60v14" />
          <rect x="46" y="74" width="28" height="9" rx="2" />
          <rect x="38" y="83" width="44" height="13" rx="3" {...TINT} />
          <path d="M60 26l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" {...SOLID} />
        </>
      );
    case "kitab":
      return (
        <>
          <path d="M34 104l52-38M86 104L34 66" />
          <path d="M60 64c-10-8-24-10-38-8V22c14-2 28 0 38 8 10-8 24-10 38-8v34c-14-2-28 0-38 8z" {...TINT} />
          <path d="M60 30v34M30 32h18M30 42h18M72 32h18M72 42h18" />
        </>
      );
    case "import":
      return (
        <>
          <rect x="16" y="20" width="64" height="80" rx="8" {...TINT} />
          <path d="M16 40h64M16 60h64M16 80h64M40 20v80" />
          <circle cx="88" cy="84" r="20" {...WHITE} />
          <path d="M88 95V73M79 82l9-9 9 9" />
        </>
      );
    case "kenaikan":
      return (
        <>
          <path d="M14 104V86h22V68h22V50h22V32h24v72z" {...TINT} />
          <path d="M100 32V12M100 12H86l4 5-4 5h14M18 58L46 30M46 30H34M46 30v12" />
        </>
      );
  }
}

/** Ilustrasi menu. Warna garis = `color` (bawaan: warna menu di ART_TONE). */
export function Illustration({ kind, className, color }: { kind: ArtKind; className?: string; color?: string }) {
  return (
    <svg
      viewBox="0 0 120 120"
      className={className}
      style={{ color: color ?? ART_TONE[kind].line }}
      fill="none"
      stroke="currentColor"
      strokeWidth={3}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <Art kind={kind} />
    </svg>
  );
}
