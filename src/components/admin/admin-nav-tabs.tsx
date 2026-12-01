"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  UserCheck,
  Users,
  Shield,
  Building2,
  Package,
  ClipboardList,
  BarChart3,
  MessageSquare,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { AdminTierLevel } from "@/lib/admin-helpers";

interface AdminNavTabsProps {
  isSuperAdmin: boolean;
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
  accent?: "teal" | "rose";
}

export function AdminNavTabs({
  isSuperAdmin,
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
      id: "pengguna",
      label: "Kelola Pengguna",
      href: "/admin/pengguna",
      icon: Users,
      isActive: (p) => p.startsWith("/admin/pengguna"),
      visible: isSuperOrAdminPusat,
    },
    {
      id: "bidang",
      label: "Admin Bidang",
      href: "/admin/bidang",
      icon: Shield,
      isActive: (p) => p.startsWith("/admin/bidang"),
      visible: isSuperOrAdminPusat || isAdminKota,
    },
    {
      id: "komunitas",
      label: "Kelola Komunitas",
      href: "/admin/komunitas",
      icon: Building2,
      isActive: (p) => p.startsWith("/admin/komunitas"),
      visible: isSuperOrAdminPusat || isAdminKota,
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
      id: "cek_progres",
      label: "Cek Progres",
      href: "/cek-progres",
      icon: BarChart3,
      isActive: (p) => p.startsWith("/cek-progres"),
      visible: canSeeCekProgres,
      accent: "teal",
    },
    {
      id: "chat",
      label: "Grup & Chat",
      href: "/kabar?tab=percakapan",
      icon: MessageSquare,
      isActive: () => false,
      visible: true,
    },
    {
      id: "sistem",
      label: "Pembersih Data",
      href: "/admin/sistem",
      icon: Trash2,
      isActive: (p) => p.startsWith("/admin/sistem"),
      visible: isSuperAdmin,
      accent: "rose",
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
                    ? tab.accent === "rose"
                      ? "bg-rose-600 text-white border-rose-600 shadow-xs font-bold"
                      : "bg-primary text-primary-foreground border-primary shadow-xs font-bold"
                    : tab.accent === "teal"
                    ? "text-teal-700 dark:text-teal-300 bg-teal-500/10 border-teal-500/20 hover:bg-teal-500/20"
                    : tab.accent === "rose"
                    ? "text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/20 hover:bg-rose-500/20"
                    : "text-muted-foreground border-transparent hover:text-foreground hover:bg-muted hover:border-border"
                )}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    active
                      ? "text-white"
                      : tab.accent === "teal"
                      ? "text-teal-700 dark:text-teal-300"
                      : tab.accent === "rose"
                      ? "text-rose-600 dark:text-rose-400"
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
