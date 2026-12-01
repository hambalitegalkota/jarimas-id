"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  UserCheck,
  Package,
  ClipboardList,
  BarChart3,
  MessageSquare,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AdminTierLevel } from "@/lib/admin-helpers";

interface AdminNavTabsProps {
  isSuperOrAdminPusat: boolean;
  isAdminKota: boolean;
  tierLevel: AdminTierLevel | null;
}

interface AdminTabItem {
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: (pathname: string) => boolean;
  visible: boolean;
  accent?: boolean;
}

export function AdminNavTabs({
  isSuperOrAdminPusat,
  isAdminKota,
  tierLevel,
}: AdminNavTabsProps) {
  const pathname = usePathname();

  const canSeeCekProgres =
    isSuperOrAdminPusat ||
    isAdminKota ||
    tierLevel === "admin_kecamatan" ||
    tierLevel === "admin_kelurahan" ||
    tierLevel === "admin_komunitas";

  const tabs: AdminTabItem[] = [
    {
      id: "verifikasi",
      label: "Pusat Verifikasi",
      href: "/admin/verifikasi",
      icon: UserCheck,
      isActive: (p) => p === "/admin" || p.startsWith("/admin/verifikasi"),
      visible: true,
    },
    {
      id: "market",
      label: "Kelola Produk",
      href: "/admin/market",
      icon: Package,
      isActive: (p) => p.startsWith("/admin/market"),
      visible: isSuperOrAdminPusat,
    },
    {
      id: "pesanan",
      label: "Transaksi & Resi",
      href: "/admin/pesanan",
      icon: ClipboardList,
      isActive: (p) => p.startsWith("/admin/pesanan"),
      visible: isSuperOrAdminPusat,
    },
    {
      id: "kendali_kota",
      label: isSuperOrAdminPusat ? "Pengguna & Kota" : "Bidang & Komunitas",
      href: isSuperOrAdminPusat
        ? "/profil?section=kelola_pengguna"
        : "/profil?section=admin_bidang",
      icon: Shield,
      isActive: () => false,
      visible: isSuperOrAdminPusat || isAdminKota,
    },
    {
      id: "cek_progres",
      label: "Cek Progres",
      href: "/cek-progres",
      icon: BarChart3,
      isActive: (p) => p.startsWith("/cek-progres"),
      visible: canSeeCekProgres,
      accent: true,
    },
    {
      id: "chat",
      label: "Grup & Chat",
      href: "/kabar?tab=percakapan",
      icon: MessageSquare,
      isActive: () => false,
      visible: true,
    },
  ];

  return (
    <div className="border-t border-border bg-background/50">
      <div className="container mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-2 scrollbar-none">
        {tabs
          .filter((tab) => tab.visible)
          .map((tab) => {
            const Icon = tab.icon;
            const active = tab.isActive(pathname);

            return (
              <Link
                key={tab.id}
                href={tab.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 min-h-[44px] h-11 text-xs font-semibold transition-all border whitespace-nowrap",
                  active
                    ? "bg-primary text-primary-foreground border-primary shadow-xs font-bold"
                    : tab.accent
                    ? "text-teal-700 dark:text-teal-300 bg-teal-500/10 border-teal-500/20 hover:bg-teal-500/20"
                    : "text-muted-foreground border-transparent hover:text-foreground hover:bg-muted hover:border-border"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active
                      ? "text-primary-foreground"
                      : tab.accent
                      ? "text-teal-700 dark:text-teal-300"
                      : "text-primary"
                  )}
                />
                <span>{tab.label}</span>
              </Link>
            );
          })}
      </div>
    </div>
  );
}
