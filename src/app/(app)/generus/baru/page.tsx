import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireGenerusWriter } from "@/lib/auth";
import { listJenjang, listScopeUnits } from "@/lib/generus";
import { buildUnitTree } from "@/lib/unit-tree";
import { createGenerus } from "../actions";
import { GenerusForm } from "../generus-form";
import { PageLoading } from "@/components/page-loading";

export const metadata: Metadata = { title: "Tambah Generus" };

export default function BaruPage() {
  return (
    <>
      <BackLink href="/generus">Kembali ke daftar generus</BackLink>
      <PageHeader art="generus" title="Tambah generus" />
      <Card className="max-w-3xl">
        <CardContent>
          <Suspense fallback={<PageLoading />}>
            <FormLoader />
          </Suspense>
        </CardContent>
      </Card>
    </>
  );
}

async function FormLoader() {
  const me = await requireGenerusWriter();
  const [jenjang, options] = await Promise.all([listJenjang(me.claims), listScopeUnits(me.claims, "write")]);
  const kelompok = await buildUnitTree(me.claims, options.map((u) => u.id));
  return <GenerusForm action={createGenerus} defaults={{}} jenjang={jenjang} kelompok={kelompok} submitLabel="Simpan generus" />;
}
