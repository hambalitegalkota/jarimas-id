import { Metadata } from "next";
import { redirect } from "next/navigation";
import { Trash2 } from "lucide-react";
import { getAdminPortalContext } from "@/lib/admin-session";
import { CleanupTestDataTool } from "@/components/admin/cleanup-test-data-tool";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pembersih Data & Sistem | Portal Super Admin JARIMAS-ID",
  description:
    "Utilitas pembersihan data uji coba dan pemeliharaan basis data khusus Super Admin.",
};

export default async function AdminSistemPage() {
  const { user, isSuperAdmin } = await getAdminPortalContext();

  if (!user) {
    redirect("/login");
  }

  if (!isSuperAdmin) {
    redirect("/admin/verifikasi");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-rose-500/25 bg-rose-500/5 p-4 shadow-xs">
        <div className="flex items-start sm:items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30">
            <Trash2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-foreground">
              Pembersih Data Uji Coba &amp; Utilitas Sistem
            </h1>
            <p className="text-xs text-muted-foreground">
              Khusus Root Owner (Super Admin). Tindakan pembersihan bersifat permanen — gunakan dengan hati-hati.
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto rounded-md border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wider">
          ROOT ONLY
        </span>
      </div>

      <CleanupTestDataTool />
    </div>
  );
}
