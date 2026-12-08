import { FlashToast } from "@/components/toast";
import { Suspense } from "react";
import { StickyColumns } from "@/components/sticky-columns";
import type { Metadata } from "next";
import Link from "@/components/app-link";
import { BackLink, PageHeader, Pill } from "@/components/page-header";
import { initials } from "@/components/shell/nav";
import { ART_TONE } from "@/components/illustration";
import { isKliik } from "@/lib/brand";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ATTENDANCE_LABEL, getGenerusAttendance } from "@/lib/agenda";
import { getGenerusCapaian, listPublishedPeriods, pickActivePeriod } from "@/lib/capaian";
import { kitabStatus } from "@/lib/kurikulum-format";
import { canMutateGenerus, canWriteGenerus, requireGenerusReader } from "@/lib/auth";
import {
  ageOn,
  formatDate,
  getGenerus,
  jenjangLabel,
  listJenjang,
  listScopeUnits,
  STATUS_LABEL,
  type GenerusDetail,
} from "@/lib/generus";
import { updateGenerus } from "../actions";
import { GenerusForm } from "../generus-form";
import { buildUnitTree } from "@/lib/unit-tree";
import { formatDateTime } from "@/lib/time";
import { DeleteForm, MutateForm, ReactivateForm, ReissueCardForm, StatusForm } from "./forms";
import { PageLoading } from "@/components/page-loading";
import { kurikulumEnabled } from "@/lib/features";

export const metadata: Metadata = { title: "Detail Generus" };

export default function DetailPage({ params, searchParams }: PageProps<"/generus/[id]">) {
  return (
    <>
      <BackLink href="/generus">Kembali ke daftar generus</BackLink>
      <Suspense fallback={<PageLoading />}>
        <Detail params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Detail({ params, searchParams }: Pick<PageProps<"/generus/[id]">, "params" | "searchParams">) {
  const [me, { id }, sp] = await Promise.all([requireGenerusReader(), params, searchParams]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const g = await getGenerus(me.claims, id);
  if (!g) notFound();

  const writer = canWriteGenerus(me);
  const mutator = canMutateGenerus(me);
  const [jenjang, mutateTargets, kehadiran, periods] = await Promise.all([
    writer ? listJenjang(me.claims) : Promise.resolve([]),
    mutator && g.status === "aktif" ? listScopeUnits(me.claims, "mutate") : Promise.resolve([]),
    getGenerusAttendance(me.claims, g.id, 10),
    kurikulumEnabled() ? listPublishedPeriods(me.claims) : Promise.resolve([]),
  ]);
  const mutateTree = await buildUnitTree(me.claims, mutateTargets.filter((u) => u.id !== g.kelompokId).map((u) => u.id));
  const period = pickActivePeriod(periods);
  const capaian = period ? await getGenerusCapaian(me.claims, g.id, period.id) : [];
  const dinilai = capaian.filter((t) => !t.optional && (t.kitab || t.materi?.assessment === "generus"));
  const tuntas = dinilai.filter((t) => (t.kitab ? kitabStatus(t.position, t.kitab.from, t.kitab.to) : t.status) === "tuntas").length;

  return (
    <>
      <FlashToast message={sp.pesan === "dibuat" ? "Generus ditambahkan." : null} />
      {isKliik ? (
        <div className="flex items-center gap-4">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-bold text-secondary-foreground md:size-16">
            {initials(g.name)}
          </span>
          <PageHeader
            title={g.name}
            badges={<Pill tone={g.status === "aktif" ? "ok" : "muted"}>{STATUS_LABEL[g.status]}</Pill>}
            description={`${jenjangLabel(g.jenjang, g.kategori)} · ${ageOn(g.birthDate)} tahun · Kelompok ${g.kelompok}, Desa ${g.desa}`}
          />
        </div>
      ) : (
        <PageHeader
          art="generus"
          lead={
            <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] border-[3px] border-white bg-card font-heading text-lg font-extrabold shadow-card md:size-[72px] md:text-2xl" style={{ color: ART_TONE[g.gender === "L" ? "generus" : "wilayah"].line }}>
              {initials(g.name)}
            </span>
          }
          title={g.name}
          badges={<Pill tone={g.status === "aktif" ? "ok" : "muted"}>{STATUS_LABEL[g.status]}</Pill>}
          description={`${jenjangLabel(g.jenjang, g.kategori)} · ${ageOn(g.birthDate)} tahun · Kelompok ${g.kelompok}, Desa ${g.desa}`}
        />
      )}

      <StickyColumns className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Data diri</CardTitle>
          </CardHeader>
          <CardContent>
            {writer ? (
              <GenerusForm
                action={updateGenerus}
                defaults={{
                  id: g.id,
                  name: g.name,
                  gender: g.gender,
                  birthDate: g.birthDate,
                  jenjangId: g.jenjangId,
                  kategoriId: g.kategoriId,
                  school: g.school,
                  guardianName: g.guardianName,
                  guardianPhone: g.guardianPhone,
                  notes: g.notes,
                }}
                jenjang={jenjang}
                submitLabel="Simpan perubahan"
              />
            ) : (
              <ReadOnly g={g} />
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-6">
          {period && (
            <Card>
              <CardHeader>
                <CardTitle>Capaian Periode {period.name}</CardTitle>
                <CardDescription>
                  {dinilai.length > 0 ? `${tuntas} dari ${dinilai.length} target tuntas` : "Tidak ada target yang dinilai per generus."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Link href={`/capaian/generus/${g.id}?periode=${period.id}`} className={buttonVariants({ variant: "outline" })}>
                  {writer ? "Lihat & isi capaian" : "Lihat capaian"}
                </Link>
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Kehadiran</CardTitle>
              <CardDescription>
                {kehadiran.stats.total > 0
                  ? `${Math.round((kehadiran.stats.hadir / kehadiran.stats.total) * 100)}% hadir dari ${kehadiran.stats.total} agenda yang sudah dikunci · ${kehadiran.stats.alpa} alpa`
                  : "Belum ada agenda yang dikunci."}
              </CardDescription>
            </CardHeader>
            {kehadiran.rows.length > 0 && (
              <CardContent>
                <ul className="flex flex-col gap-1.5 text-sm">
                  {kehadiran.rows.map((r) => (
                    <li key={r.agendaId} className="relative -mx-2 flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-secondary/40">
                      <Link href={`/agenda/${r.agendaId}`} className="min-w-0 truncate after:absolute after:inset-0 after:content-['']">
                        <span className="text-muted-foreground">{formatDateTime(r.startsAt)}</span> · {r.title}
                      </Link>
                      <Badge variant={r.status === "alpa" ? "destructive" : r.status === "hadir" ? "secondary" : "outline"}>
                        {ATTENDANCE_LABEL[r.status]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </CardContent>
            )}
          </Card>

          {writer && (
            <Card>
              <CardHeader>
                <CardTitle>Status keanggotaan</CardTitle>
                <CardDescription>
                  {g.status === "aktif"
                    ? "Tandai bila generus merantau, menikah, atau pindah ke luar daerah."
                    : `${STATUS_LABEL[g.status]} sejak ${g.statusDate ? formatDate(g.statusDate) : "-"}${g.statusNote ? ` — ${g.statusNote}` : ""}.`}
                </CardDescription>
              </CardHeader>
              <CardContent>{g.status === "aktif" ? <StatusForm id={g.id} /> : <ReactivateForm id={g.id} />}</CardContent>
            </Card>
          )}

          {writer && g.status === "aktif" && (
            <Card>
              <CardHeader>
                <CardTitle>Kartu QR</CardTitle>
                <CardDescription>Dipakai untuk presensi scan di pengajian desa/daerah.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Link href={`/generus/kartu?id=${g.id}`} className={`${buttonVariants({ variant: "outline", size: "sm" })} w-fit`}>
                  Cetak kartu
                </Link>
                <ReissueCardForm id={g.id} />
              </CardContent>
            </Card>
          )}

          {mutator && g.status === "aktif" && (
            <Card>
              <CardHeader>
                <CardTitle>Pindah kelompok</CardTitle>
                <CardDescription>Mutasi di dalam daerah. Riwayat kehadiran tetap tersimpan.</CardDescription>
              </CardHeader>
              <CardContent>
                <MutateForm id={g.id} units={mutateTree} />
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Riwayat</CardTitle>
            </CardHeader>
            <CardContent>
              {g.history.length === 0 ? (
                <p className="text-sm text-muted-foreground">Belum ada perubahan status atau kelompok.</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {g.history.map((h, i) => (
                    <li key={i}>
                      <span className="text-muted-foreground">
                        {h.at.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}
                      </span>{" "}
                      — {h.text}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {writer && (
            <Card>
              <CardHeader>
                <CardTitle>Hapus data</CardTitle>
                <CardDescription>
                  Hanya untuk data yang salah input. Untuk generus yang merantau, menikah, atau pindah, ubah statusnya.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DeleteForm id={g.id} name={g.name} />
              </CardContent>
            </Card>
          )}
        </div>
      </StickyColumns>
    </>
  );
}

function ReadOnly({ g }: { g: GenerusDetail }) {
  const rows: [string, string | null][] = [
    ["Jenis kelamin", g.gender === "L" ? "Laki-laki" : "Perempuan"],
    ["Tanggal lahir", formatDate(g.birthDate)],
    ["Jenjang", jenjangLabel(g.jenjang, g.kategori)],
    ["Sekolah / kelas", g.school],
    ["Orang tua/wali", g.guardianName],
    ["No. HP orang tua/wali", g.guardianPhone],
    ["Catatan", g.notes],
  ];
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-[auto_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd>{v || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
