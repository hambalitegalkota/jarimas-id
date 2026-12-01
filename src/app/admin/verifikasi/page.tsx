import { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getAdminPortalContext } from "@/lib/admin-session";
import { getPendingApprovals } from "@/app/actions/admin";
import { VerificationCenter } from "@/components/admin/verification-center";
import type { PendingApprovalItem } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pusat Verifikasi & Permohonan Warga | Portal Admin JARIMAS-ID",
  description:
    "Pusat persetujuan berjenjang dan verifikasi permohonan peran admin maupun keanggotaan warga se-Kota Tegal.",
};

export default async function AdminVerifikasiPage() {
  const { user, userAdminInfo, isSuperAdmin } = await getAdminPortalContext();

  if (!user) {
    redirect("/login");
  }

  if (!userAdminInfo.isAdmin) {
    redirect("/profil");
  }

  const pendingApprovalsResult = await getPendingApprovals();
  const pendingApprovals: PendingApprovalItem[] = pendingApprovalsResult.data || [];

  return (
    <div className="space-y-5">
      {/* Sub-header informasi cakupan wewenang admin */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 shadow-xs">
        <div className="flex items-start sm:items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-foreground">
              {userAdminInfo.panelTitle || "Pusat Verifikasi Berjenjang"}
            </h1>
            <p className="text-xs text-muted-foreground">
              Cakupan wewenang:{" "}
              <span className="font-semibold text-foreground">
                {userAdminInfo.wilayahLabel || "Wilayah / Lembaga Binaan"}
              </span>
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto rounded-md border border-secondary/30 bg-secondary/10 px-2.5 py-1 text-[11px] font-bold text-secondary uppercase tracking-wider">
          {userAdminInfo.tierBadgeLabel}
        </span>
      </div>

      {/* Komponen VerificationCenter (Single Source of Truth) */}
      <VerificationCenter
        initialApprovals={pendingApprovals}
        viewerTier={userAdminInfo.tierLevel}
        isSuperAdmin={isSuperAdmin}
      />
    </div>
  );
}
