import { Suspense } from "react";
import type { Metadata } from "next";
import { BackLink, PageHeader, Pill } from "@/components/page-header";
import { initials } from "@/components/shell/nav";
import { isKliik } from "@/lib/brand";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAccount, listRoleUnitTree } from "@/lib/accounts";
import { requireSuperadmin, roleLabel } from "@/lib/auth";
import { removeRole, setActive } from "../actions";
import { InlineAction } from "@/components/inline-action";
import { AddRoleForm, ProfileForm, ResetPasswordForm } from "./forms";
import { PageLoading } from "@/components/page-loading";

export const metadata: Metadata = { title: "Detail Akun" };

export default function DetailPage({ params }: PageProps<"/admin/akun/[id]">) {
  return (
    <>
      <BackLink href="/admin/akun">Kembali ke daftar akun</BackLink>
      <Suspense fallback={<PageLoading />}>
        <Detail params={params} />
      </Suspense>
    </>
  );
}

async function Detail({ params }: Pick<PageProps<"/admin/akun/[id]">, "params">) {
  const [me, { id }] = await Promise.all([requireSuperadmin(), params]);
  if (!z.string().uuid().safeParse(id).success) notFound();
  const [account, units] = await Promise.all([getAccount(me.claims, id), listRoleUnitTree(me)]);
  if (!account) notFound();
  const isSelf = account.id === me.id;

  return (
    <>
      {/* KLIIK JM: avatar di samping judul; generus: avatar di dalam kartu judul pastel. */}
      <div className={isKliik ? "flex items-center gap-4" : "contents"}>
        {isKliik && (
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-secondary text-lg font-bold text-secondary-foreground md:size-16">
            {initials(account.name)}
          </span>
        )}
        <PageHeader art="akun"
          lead={
            <span className="flex size-14 shrink-0 items-center justify-center rounded-[18px] border-[3px] border-white bg-card font-heading text-lg font-extrabold text-[#2E6A80] shadow-card md:size-[72px] md:text-2xl">
              {initials(account.name)}
            </span>
          }
          title={account.name}
          description={account.email}
          badges={
            <>
              {account.active ? <Pill tone="ok">Aktif</Pill> : <Pill tone="danger">Nonaktif</Pill>}
              {account.mustChangePassword && <Pill tone="muted">Password sementara</Pill>}
            </>
          }
        />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profil</CardTitle>
          </CardHeader>
          <CardContent>
            <ProfileForm id={account.id} name={account.name} phone={account.phone} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Peran</CardTitle>
            <CardDescription>Hak akses berlaku untuk unit tersebut dan seluruh unit di bawahnya.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {account.roles.length === 0 && <p className="text-sm text-muted-foreground">Belum punya peran.</p>}
            <ul className="flex flex-col gap-2">
              {account.roles.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm">
                  <span>
                    {roleLabel(r)} · <span className="text-muted-foreground">{r.unitName}</span>
                  </span>
                  {!(isSelf && r.role === "superadmin") && (
                    <InlineAction
                      action={removeRole}
                      fields={{ userId: account.id, roleId: r.id }}
                      confirm={{ title: `Hapus peran ${roleLabel(r)} di ${r.unitName}?`, description: "Akses akun ini ke unit tersebut langsung dicabut.", confirmLabel: "Hapus peran", destructive: true }}
                    >
                      Hapus
                    </InlineAction>
                  )}
                </li>
              ))}
            </ul>
            <AddRoleForm userId={account.id} units={units} />
          </CardContent>
        </Card>

        {!isSelf && (
          <Card>
            <CardHeader>
              <CardTitle>Keamanan</CardTitle>
              <CardDescription>
                Reset membuat password sementara baru. Menonaktifkan akun langsung memutus akses & login.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <ResetPasswordForm id={account.id} email={account.email} />
              <InlineAction
                action={setActive}
                fields={{ id: account.id, active: String(!account.active) }}
                variant={account.active ? "destructive" : "outline"}
                size="default"
                confirm={
                  account.active
                    ? { title: `Nonaktifkan akun ${account.name}?`, description: "Akun langsung keluar dari semua perangkat dan tidak bisa login sampai diaktifkan kembali.", confirmLabel: "Nonaktifkan", destructive: true }
                    : undefined
                }
              >
                {account.active ? "Nonaktifkan akun" : "Aktifkan kembali"}
              </InlineAction>
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
