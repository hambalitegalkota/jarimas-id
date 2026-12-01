import { Metadata } from "next";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { getAdminPortalContext } from "@/lib/admin-session";
import { getRegisteredUsers } from "@/app/actions/pertemanan";
import { AdminUserManagementCard } from "@/components/admin/super-admin-warga-monitoring-tool";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kelola Pengguna & Penempatan | Portal Admin JARIMAS-ID",
  description:
    "Manajemen akun warga terdaftar, penempatan komunitas, dan kenaikan peran tingkat pusat.",
};

export default async function AdminPenggunaPage() {
  const { user, userAdminInfo, isSuperOrAdminPusat } = await getAdminPortalContext();

  if (!user) {
    redirect("/login");
  }

  if (!isSuperOrAdminPusat) {
    redirect("/admin/verifikasi");
  }

  const registeredUsersResult = await getRegisteredUsers();
  const users = registeredUsersResult.users || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 shadow-xs">
        <div className="flex items-start sm:items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-foreground">
              Kelola Pengguna &amp; Penempatan Komunitas
            </h1>
            <p className="text-xs text-muted-foreground">
              Pantau akun warga terdaftar, atur keanggotaan komunitas, dan kelola hak akses global.
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto rounded-md border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-bold font-mono text-primary">
          {users.length.toLocaleString("id-ID")} PENGGUNA
        </span>
      </div>

      <AdminUserManagementCard
        initialUsers={users}
        currentUserId={user.id}
        viewerTier={userAdminInfo.tierLevel}
      />
    </div>
  );
}
