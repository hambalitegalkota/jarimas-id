import { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shield } from "lucide-react";
import { getAdminPortalContext } from "@/lib/admin-session";
import { getRegisteredUsers } from "@/app/actions/pertemanan";
import { AdminBidangManagementCard } from "@/components/admin/admin-bidang-management-card";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Manajemen Admin 6 Bidang SPM | Portal Admin JARIMAS-ID",
  description:
    "Pengangkatan dan pengelolaan Admin Bidang Layanan 6 Standar Pelayanan Minimal (SPM) Kota Tegal.",
};

export default async function AdminBidangPage() {
  const { user, userAdminInfo, isSuperOrAdminPusat, isAdminKota } =
    await getAdminPortalContext();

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
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-foreground">
              Manajemen Admin 6 Bidang Layanan SPM
            </h1>
            <p className="text-xs text-muted-foreground">
              Tetapkan koordinator admin untuk bidang Pendidikan, Kesehatan, Pekerjaan Umum, Perumahan Rakyat, Trantibum Linmas, dan Sosial.
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto rounded-md border border-secondary/30 bg-secondary/10 px-2.5 py-1 text-[11px] font-bold text-secondary uppercase tracking-wider">
          6 BIDANG SPM
        </span>
      </div>

      <AdminBidangManagementCard
        registeredUsers={users}
        currentUserId={user.id}
        viewerTier={userAdminInfo.tierLevel ?? undefined}
      />
    </div>
  );
}
