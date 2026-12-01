import { redirect } from "next/navigation";
import Link from "next/link";
import { ShieldAlert, ArrowLeft, Store } from "lucide-react";
import { getAdminPortalContext } from "@/lib/admin-session";
import { PrintButton } from "@/components/ui/print-button";
import { AdminNavTabs } from "@/components/admin/admin-nav-tabs";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const {
    user,
    namaLengkap,
    userAdminInfo,
    isSuperAdmin,
    isAdminPusat,
    isSuperOrAdminPusat,
    isAdminKota,
  } = await getAdminPortalContext();

  if (!user) {
    redirect("/login");
  }

  if (!userAdminInfo.isAdmin) {
    redirect("/profil");
  }

  const portalTitle = isSuperAdmin
    ? "PORTAL SUPER ADMIN"
    : isAdminPusat
    ? "PORTAL ADMIN PUSAT"
    : isAdminKota
    ? "PORTAL ADMIN KOTA TEGAL"
    : "PORTAL ADMIN TERPADU";

  const badgeText = isSuperAdmin
    ? "ROOT OWNER"
    : isAdminPusat
    ? "MANAJERIAL GLOBAL"
    : userAdminInfo.tierBadgeLabel.toUpperCase();

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Header Admin */}
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-md shadow-xs">
        <div className="container mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary font-bold">
              <ShieldAlert className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs sm:text-sm font-bold tracking-tight text-foreground uppercase truncate">
                  {portalTitle}
                </span>
                <span className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-2xs font-semibold text-primary shrink-0">
                  {badgeText}
                </span>
              </div>
              <p className="text-2xs text-muted-foreground truncate">
                Operator: <span className="text-foreground font-medium">{namaLengkap}</span>
                {userAdminInfo.wilayahLabel ? ` • ${userAdminInfo.wilayahLabel}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PrintButton
              variant="outline"
              size="sm"
              hideTextOnMobile={true}
              className="min-h-[44px] h-11"
            />
            {isSuperOrAdminPusat && (
              <Link
                href="/market"
                className="inline-flex min-h-[44px] h-11 items-center gap-1.5 rounded-lg border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-muted hover:border-primary/40 transition-colors shadow-xs"
              >
                <Store className="h-4 w-4 text-primary" />
                <span className="hidden sm:inline">Lihat Toko</span>
              </Link>
            )}
            <Link
              href="/profil"
              className="inline-flex min-h-[44px] h-11 items-center gap-1.5 rounded-lg bg-muted px-3.5 text-xs font-semibold text-foreground hover:bg-muted/80 transition-colors shadow-xs"
            >
              <ArrowLeft className="h-4 w-4 text-muted-foreground" />
              <span className="hidden sm:inline">Profil Saya</span>
            </Link>
          </div>
        </div>

        {/* Horizontal Scrollable Navigation Tabs Filtered by Role */}
        <AdminNavTabs
          isSuperAdmin={isSuperAdmin}
          isSuperOrAdminPusat={isSuperOrAdminPusat}
          isAdminKota={isAdminKota}
          tierLevel={userAdminInfo.tierLevel}
        />
      </header>

      {/* Main Admin Content */}
      <main className="container mx-auto max-w-6xl px-4 py-6 pb-24">
        {children}
      </main>
    </div>
  );
}
