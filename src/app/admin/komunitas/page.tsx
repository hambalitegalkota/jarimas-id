import { Metadata } from "next";
import { redirect } from "next/navigation";
import { Building2 } from "lucide-react";
import { getAdminPortalContext } from "@/lib/admin-session";
import { getRegisteredUsers } from "@/app/actions/pertemanan";
import { KomunitasManagementTools } from "@/components/admin/komunitas-management-tools";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kelola Master Komunitas | Portal Admin JARIMAS-ID",
  description:
    "Pencarian, penambahan, penyuntingan, dan sinkronisasi data master komunitas Kota Tegal.",
};

export default async function AdminKomunitasPage() {
  const { user, isSuperOrAdminPusat, isAdminKota } = await getAdminPortalContext();

  if (!user) {
    redirect("/login");
  }

  if (!isSuperOrAdminPusat && !isAdminKota) {
    redirect("/admin/verifikasi");
  }

  const registeredUsersResult = await getRegisteredUsers();
  const users = registeredUsersResult.users || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 shadow-xs">
        <div className="flex items-start sm:items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
            <Building2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-foreground">
              Kelola Master Komunitas Kota Tegal
            </h1>
            <p className="text-xs text-muted-foreground">
              Tambah, perbarui, sinkronkan keanggotaan, dan kelola daftar Posyandu, Satuan PAUD, PKBM/SKB, serta Warga Kita.
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary uppercase tracking-wider">
          MASTER DATA
        </span>
      </div>

      <KomunitasManagementTools registeredUsers={users} />
    </div>
  );
}
