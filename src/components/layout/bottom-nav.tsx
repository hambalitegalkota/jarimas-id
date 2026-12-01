"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Home, Users, ShoppingBag, MessageSquare, User, MessageCircleQuestion } from "lucide-react";
import { TanyaAdminButton } from "@/components/warga/tanya-admin-button";
import { cn } from "@/lib/utils";
import { useGlobalMessageNotification } from "@/components/notifications/global-message-notification-provider";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | number;
  badgeVariant?: "danger" | "emerald" | "amber";
  isActive: (pathname: string) => boolean;
  isTanyaAdmin?: boolean;
}

// Flag status fitur Market (Set ke `true` jika fitur Market siap diluncurkan ke publik)
export const SHOW_MARKET_FEATURE = true;

export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { totalUnreadCount, currentUserId, openLatestUnreadConversation } = useGlobalMessageNotification();

  const NAV_ITEMS: NavItem[] = [
    {
      label: "Beranda",
      href: "/",
      icon: Home,
      isActive: (pathname: string) => pathname === "/",
    },
    {
      label: "Komunitas",
      href: "/komunitas",
      icon: Users,
      isActive: (pathname: string) =>
        pathname.startsWith("/komunitas") || pathname.startsWith("/kotategal"),
    },
    ...(SHOW_MARKET_FEATURE
      ? [
          {
            label: "Market",
            href: "/market",
            icon: ShoppingBag,
            isActive: (pathname: string) => pathname.startsWith("/market"),
          },
        ]
      : []),
    {
      label: "Kabar",
      href: totalUnreadCount > 0 ? "/kabar?tab=percakapan" : "/kabar",
      icon: MessageSquare,
      badge:
        totalUnreadCount > 0
          ? totalUnreadCount > 99
            ? "99+"
            : totalUnreadCount
          : undefined,
      badgeVariant: "danger",
      isActive: (pathname: string) => pathname.startsWith("/kabar"),
    },
    {
      label: "Profil",
      href: "/profil",
      icon: User,
      isActive: (pathname: string) => pathname.startsWith("/profil"),
    },
    {
      label: "Tanya Admin",
      href: "#tanya-admin",
      icon: MessageCircleQuestion,
      isTanyaAdmin: true,
      isActive: () => false,
    },
  ];

  // Jangan render navbar di halaman auth fullscreen tertentu atau halaman maintenance
  const hideOnPaths = ["/login", "/register", "/maintenance"];
  const shouldHide = hideOnPaths.some((path) => pathname.startsWith(path));

  if (shouldHide) {
    return null;
  }

  return (
    <nav
      aria-label="Navigasi Utama Bawah"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur-md shadow-lg pb-[env(safe-area-inset-bottom,0px)] print:hidden"
    >
      <div className="mx-auto flex h-16 w-full max-w-md items-center justify-around px-2 sm:max-w-lg md:max-w-xl">
        {NAV_ITEMS.map((item) => {
          if (item.isTanyaAdmin) {
            return (
              <TanyaAdminButton
                key="tanya-admin-bottom-nav"
                currentUserId={currentUserId}
                variant="nav"
              />
            );
          }

          const active = item.isActive(pathname);
          const Icon = item.icon;
          const hasBadge = item.badge !== undefined && item.badge !== null && item.badge !== 0;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                if (item.label === "Kabar") {
                  if (totalUnreadCount > 0) {
                    e.preventDefault();
                    router.push("/kabar?tab=percakapan");
                  }
                }
              }}
              className={cn(
                "group relative flex h-full flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 transition-all outline-none",
                active
                  ? "text-primary font-extrabold"
                  : hasBadge
                  ? "text-foreground font-bold"
                  : "text-muted-foreground hover:text-foreground font-medium"
              )}
            >
              {/* Active Top Bar Indicator */}
              {active && (
                <span className="absolute top-0 h-1 w-10 bg-primary rounded-full shadow-xs shadow-primary/50" />
              )}

              {/* Icon Container with Radiant Badge */}
              <div className="relative flex items-center justify-center">
                <Icon
                  className={cn(
                    "h-5 w-5 sm:h-6 sm:w-6 transition-all",
                    active
                      ? "text-primary stroke-[2.5px] scale-105"
                      : hasBadge
                      ? "text-foreground stroke-[2.2px]"
                      : "text-muted-foreground stroke-[2px]"
                  )}
                />

                {/* Prominent High-Visibility Interactive Notification Badge */}
                {hasBadge && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (item.label === "Kabar") {
                        openLatestUnreadConversation();
                      }
                    }}
                    title="Klik untuk membuka percakapan belum dibaca"
                    aria-label={`${item.badge} pesan belum dibaca. Klik untuk langsung membuka percakapan`}
                    className="absolute -top-1.5 -right-3.5 flex items-center justify-center z-20 cursor-pointer hover:scale-110 active:scale-90 transition-transform p-0.5 outline-none"
                  >
                    {/* Animated Ping Radar Wave */}
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75" />

                    {/* Gradient Notification Pill */}
                    <span className="relative flex h-[19px] min-w-[19px] items-center justify-center rounded-full bg-gradient-to-r from-rose-500 via-rose-600 to-red-600 px-1 text-[10px] font-black text-white font-mono shadow-md shadow-rose-500/40 ring-2 ring-white dark:ring-slate-900 leading-none">
                      {item.badge}
                    </span>
                  </button>
                )}
              </div>

              {/* Label Text */}
              <span
                className={cn(
                  "text-[11px] sm:text-xs tracking-tight transition-colors flex items-center gap-1",
                  active
                    ? "text-primary font-black"
                    : hasBadge
                    ? "text-rose-600 dark:text-rose-400 font-black"
                    : "text-muted-foreground font-semibold"
                )}
              >
                {item.label}
                {hasBadge && !active && (
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse sm:hidden" />
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export default BottomNav;

