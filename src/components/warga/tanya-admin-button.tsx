"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { MessageCircleQuestion, Loader2 } from "lucide-react";
import { ChatDrawerModal } from "@/components/warga/chat-drawer-modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  getAdminPusatProfile,
  getTanyaAdminSessionContext,
} from "@/app/actions/pertemanan";
import { createClient } from "@/utils/supabase/client";
import { useOptionalGlobalMessageNotification } from "@/components/notifications/global-message-notification-provider";
import type { RegisteredUserItem } from "@/types/database";
import { cn } from "@/lib/utils";

interface TanyaAdminButtonProps {
  currentUserId?: string | null;
  adminPusatInitial?: RegisteredUserItem | null;
  variant?: "header" | "nav" | "badge";
  className?: string;
  showTextOnMobile?: boolean;
}

const FALLBACK_ADMIN_PUSAT: RegisteredUserItem = {
  id: "1e729af1-f5b8-4a4d-983a-13a0253c6838",
  nama_lengkap: "Admin Pusat Jarimas Indonesia",
  email: "jarimas.id@gmail.com",
  is_admin_pusat: true,
  is_super_admin: false,
  created_at: new Date().toISOString(),
  komunitas_list: [
    {
      id: "pusat",
      nama: "Admin Pusat Jarimas Indonesia",
      jenis: "warga_kita",
      peran: "Admin Pusat",
    },
  ],
};

const FALLBACK_SUPER_ADMIN: RegisteredUserItem = {
  id: "f4d9ea89-1752-4be5-a407-f5e79ea1c9e1",
  nama_lengkap: "hambali hidayat",
  email: "hambali.tegalkota@gmail.com",
  is_admin_pusat: false,
  is_super_admin: true,
  created_at: new Date().toISOString(),
  komunitas_list: [
    {
      id: "superadmin",
      nama: "Super Admin Jarimas",
      jenis: "warga_kita",
      peran: "Super Admin",
    },
  ],
};

export function TanyaAdminButton({
  currentUserId,
  adminPusatInitial,
  variant = "header",
  className,
  showTextOnMobile = false,
}: TanyaAdminButtonProps) {
  const router = useRouter();
  const notifContext = useOptionalGlobalMessageNotification();
  const contextUserId = notifContext?.currentUserId ?? null;

  const [clientUserId, setClientUserId] = useState<string | null>(null);
  const [serverVerifiedUserId, setServerVerifiedUserId] = useState<string | null>(null);
  const [hasSignedOut, setHasSignedOut] = useState(false);

  const [isOpen, setIsOpen] = useState(false);
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [targetAdmin, setTargetAdmin] = useState<RegisteredUserItem | null>(
    adminPusatInitial || null
  );

  // Sinkronkan status logout ketika prop currentUserId baru diterima dari server
  useEffect(() => {
    if (currentUserId) {
      setHasSignedOut(false);
    }
  }, [currentUserId]);

  // Sinkronkan dengan sesi Supabase browser + perubahan auth (login/logout)
  useEffect(() => {
    let isMounted = true;
    const supabase = createClient();

    supabase.auth
      .getUser()
      .then(({ data: { user } }) => {
        if (!isMounted) return;
        if (user?.id) {
          setClientUserId(user.id);
          setHasSignedOut(false);
        }
      })
      .catch(() => {
        // Fallback ke prop / context / verifikasi server saat klik
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === "SIGNED_OUT") {
        setClientUserId(null);
        setServerVerifiedUserId(null);
        setHasSignedOut(true);
        setIsOpen(false);
      } else if (session?.user?.id) {
        setClientUserId(session.user.id);
        setHasSignedOut(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Prioritas sumber identitas pengguna aktif yang konsisten antara server & client
  const resolvedUserId = hasSignedOut
    ? null
    : currentUserId || serverVerifiedUserId || contextUserId || clientUserId || null;

  const resolveRecipientForUser = (
    userId: string,
    adminProfile: RegisteredUserItem | null
  ): RegisteredUserItem => {
    const candidate = adminProfile || FALLBACK_ADMIN_PUSAT;
    return userId === candidate.id ? FALLBACK_SUPER_ADMIN : candidate;
  };

  const handleClick = async () => {
    let activeUserId = resolvedUserId;
    let admin = targetAdmin;

    // 1. Jika status login belum terlihat di state lokal (mis. prop cache/terlambat sinkron),
    // verifikasi ulang sesi aktif di browser maupun server sebelum menganggap pengguna belum login
    if (!activeUserId) {
      setIsLoading(true);
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

        if (user?.id) {
          activeUserId = user.id;
          setClientUserId(user.id);
          setHasSignedOut(false);
        } else {
          const sessionCtx = await getTanyaAdminSessionContext();
          if (sessionCtx.currentUserId) {
            activeUserId = sessionCtx.currentUserId;
            setServerVerifiedUserId(sessionCtx.currentUserId);
            setHasSignedOut(false);
            if (!admin && sessionCtx.adminProfile) {
              admin = sessionCtx.adminProfile;
              setTargetAdmin(admin);
            }
          }
        }
      } catch (err) {
        console.warn("Gagal memverifikasi sesi Tanya Admin:", err);
      } finally {
        setIsLoading(false);
      }
    }

    // Pengguna benar-benar belum registrasi / login
    if (!activeUserId) {
      setShowLoginPrompt(true);
      return;
    }

    // 2. Ambil profil admin pusat jika belum tersedia
    if (!admin) {
      setIsLoading(true);
      try {
        const fetched = await getAdminPusatProfile();
        admin = fetched || FALLBACK_ADMIN_PUSAT;
        setTargetAdmin(admin);
      } catch (err) {
        console.error("Gagal mengambil profil admin pusat:", err);
        admin = FALLBACK_ADMIN_PUSAT;
        setTargetAdmin(admin);
      } finally {
        setIsLoading(false);
      }
    }

    setIsOpen(true);
  };

  const activeTargetUser = resolvedUserId
    ? resolveRecipientForUser(resolvedUserId, targetAdmin)
    : targetAdmin || FALLBACK_ADMIN_PUSAT;

  return (
    <>
      {variant === "header" && (
        <button
          type="button"
          onClick={handleClick}
          disabled={isLoading}
          title="Tanya Admin: Mulai percakapan langsung dengan Admin Pusat Jarimas Indonesia"
          className={cn(
            "inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1.5 sm:gap-2 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 active:scale-95 text-white px-2.5 sm:px-3.5 py-1 text-xs font-bold transition-all shadow-xs cursor-pointer border border-teal-500/30",
            className
          )}
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
          ) : (
            <MessageCircleQuestion className="h-4 w-4 text-amber-300 shrink-0" />
          )}
          <span className={cn(showTextOnMobile ? "inline" : "hidden sm:inline")}>
            Tanya Admin
          </span>
          <span className="hidden md:inline-flex h-2 w-2 rounded-full bg-emerald-300 animate-pulse" />
        </button>
      )}

      {variant === "nav" && (
        <button
          type="button"
          onClick={handleClick}
          disabled={isLoading}
          title="Mulai percakapan langsung dengan Admin Pusat"
          className={cn(
            "group relative flex h-full flex-1 flex-col items-center justify-center gap-1 px-1 py-1.5 transition-all outline-none cursor-pointer text-muted-foreground hover:text-primary font-medium",
            className
          )}
        >
          <div className="relative">
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-teal-600" />
            ) : (
              <MessageCircleQuestion className="h-5 w-5 text-teal-600 transition-transform group-hover:scale-110" />
            )}
            <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-card" />
          </div>
          <span className="text-[10px] tracking-tight font-bold text-teal-700 dark:text-teal-300">
            Tanya Admin
          </span>
        </button>
      )}

      {/* Modal Percakapan Langsung dengan Admin Pusat */}
      {isOpen && (
        <ChatDrawerModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          targetUser={activeTargetUser}
          currentUserId={resolvedUserId}
        />
      )}

      {/* Dialog Ajakan Masuk untuk Tamu */}
      <ConfirmDialog
        open={showLoginPrompt}
        onOpenChange={setShowLoginPrompt}
        title="Masuk untuk Tanya Admin"
        description="Silakan masuk atau registrasi terlebih dahulu untuk memulai percakapan langsung dengan Admin Pusat Jarimas Indonesia."
        confirmLabel="Masuk Sekarang"
        cancelLabel="Nanti Saja"
        onConfirm={() => {
          setShowLoginPrompt(false);
          router.push("/login");
        }}
      />
    </>
  );
}
