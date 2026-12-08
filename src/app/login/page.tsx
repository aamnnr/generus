import { Suspense } from "react";
import type { Metadata } from "next";
import { brand, isKliik } from "@/lib/brand";
import { CheckTile } from "@/components/shell/ornament";
import { ART_TONE, Illustration, type ArtKind } from "@/components/illustration";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Masuk" };

// DESIGN.md §8.5: HP = panel di atas + kartu form; desktop = dua panel.
export default function LoginPage() {
  return isKliik ? <LoginKliik /> : <LoginIlustrasi />;
}

const ART: ArtKind[] = ["presensi", "scan", "generus", "laporan"];

/** Merek generus (desain ilustrasi): kertas hangat + empat kartu ilustrasi menu. */
function LoginIlustrasi() {
  return (
    <main className="flex min-h-dvh flex-1 bg-[#EFE9E1] lg:p-7">
      <div className="flex flex-1 flex-col overflow-hidden bg-card lg:flex-row lg:rounded-[32px]">
        <section className="flex flex-col justify-between gap-6 bg-background px-6 pt-8 pb-14 lg:flex-1 lg:p-14">
          <span className="flex items-center gap-3 font-heading text-xl font-extrabold">
            <CheckTile className="size-12" />
            {brand.fullName}
          </span>
          <div className="flex max-w-[460px] flex-col gap-3.5">
            <h1 className="font-heading text-[28px] leading-9 font-extrabold lg:text-[40px] lg:leading-[48px]">Presensi generus jadi rapi, cepat, dan tercatat.</h1>
            <p className="text-muted-foreground lg:text-[17px]">Presensi · Materi · Kitab</p>
          </div>
          <div className="grid grid-cols-4 gap-2.5 lg:gap-3.5">
            {ART.map((k) => (
              <div key={k} className="flex justify-center rounded-2xl p-2 lg:rounded-[20px] lg:p-3" style={{ backgroundColor: ART_TONE[k].bg }}>
                <Illustration kind={k} className="size-14 lg:size-[88px]" />
              </div>
            ))}
          </div>
        </section>

        <section className="relative -mt-6 flex flex-1 items-start justify-center rounded-t-[28px] bg-card px-6 pt-8 pb-10 lg:mt-0 lg:flex-[0_0_520px] lg:items-center lg:rounded-none lg:px-[72px]">
          <div className="flex w-full max-w-sm flex-col gap-5">
            <div>
              <h2 className="font-heading text-[26px] font-extrabold lg:text-[30px]">Assalamu&apos;alaikum</h2>
              <p className="mt-1 text-[15px] text-muted-foreground">Masuk dengan akun dari admin daerah.</p>
            </div>
            <Suspense>
              <LoginForm />
            </Suspense>
            <p className="text-[13px] leading-5 text-muted-foreground">Belum punya akun atau lupa password? Hubungi superadmin daerah.</p>
          </div>
        </section>
      </div>
    </main>
  );
}

function LoginKliik() {
  return (
    <main className="flex min-h-dvh flex-1 flex-col bg-background lg:flex-row">
      <section className="relative flex h-[42vh] min-h-72 flex-col items-center justify-center gap-3 overflow-hidden bg-hero text-hero-foreground lg:h-auto lg:min-h-dvh lg:flex-1">
        <h1 className="sr-only">{brand.fullName}</h1>
        {/* eslint-disable-next-line @next/next/no-img-element -- SVG statis */}
        <img src="/brand/kliik-jm-logo-putih.svg" alt="" className="relative w-[min(78%,26rem)] -translate-y-3 lg:w-[min(70%,32rem)]" />
      </section>

      <section className="relative -mt-8 flex flex-1 items-start justify-center px-4 pb-10 lg:mt-0 lg:items-center lg:px-12">
        <div className="flex w-full max-w-sm flex-col gap-5 rounded-[20px] bg-card p-6 shadow-float lg:shadow-none lg:bg-transparent lg:p-0">
          <div>
            <h2 className="text-[22px] leading-7 font-bold">Assalamu&apos;alaikum</h2>
            <p className="text-sm text-muted-foreground">Masuk dengan akun dari admin daerah.</p>
          </div>
          <Suspense>
            <LoginForm />
          </Suspense>
          <p className="text-center text-[13px] text-muted-foreground">Belum punya akun atau lupa password? Hubungi superadmin daerah.</p>
        </div>
      </section>
    </main>
  );
}
