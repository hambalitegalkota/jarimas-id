"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquare, Users, Search, CheckCheck } from "lucide-react";
import { ChatDrawerModal } from "@/components/warga/chat-drawer-modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";
import { GroupChatModal } from "./group-chat-modal";
import { CreateGrupKegiatanModal } from "./create-grup-kegiatan-modal";
import { ManageGrupMembersModal } from "./manage-grup-members-modal";
import { PercakapanPribadiTab } from "./percakapan-pribadi-tab";
import { PercakapanGrupTab } from "./percakapan-grup-tab";
import { deleteGrupKegiatan } from "@/app/actions/grup-kegiatan";
import { getGroupMessages } from "@/app/actions/pertemanan";
import { createClient } from "@/utils/supabase/client";
import { toValidUUID } from "@/lib/utils";
import { useGlobalMessageNotification } from "@/components/notifications/global-message-notification-provider";
import {
  RecentConversationItem,
  GrupChatRoom,
  RegisteredUserItem,
  JARIMAS_BOT_ID,
  JARIMAS_BOT_NAME,
} from "@/types/database";

interface PercakapanHubSectionProps {
  conversations: RecentConversationItem[];
  rooms: GrupChatRoom[];
  allUsers: RegisteredUserItem[];
  currentUserId: string | null;
  isSuperAdmin?: boolean;
  isAdminPusat?: boolean;
  canManageGrupKegiatan?: boolean;
  initialGroupId?: string | null;
}

export function PercakapanHubSection({
  conversations,
  rooms,
  allUsers,
  currentUserId,
  isSuperAdmin = false,
  isAdminPusat = false,
  canManageGrupKegiatan = false,
  initialGroupId = null,
}: PercakapanHubSectionProps) {
  const router = useRouter();
  const {
    currentUserId: ctxCurrentUserId,
    onlineUserIds,
    isUserOnline,
    totalUnreadDirect: ctxUnreadDirect,
    totalUnreadGroup: ctxUnreadGroup,
    groupUnreadCounts,
    markGroupAsRead,
    markAllMessagesAsRead,
  } = useGlobalMessageNotification();
  const effectiveUserId = currentUserId || ctxCurrentUserId || null;
  const [subTab, setSubTab] = useState<"pribadi" | "grup">("pribadi");
  const [grupFilterTab, setGrupFilterTab] = useState<"semua" | "kegiatan" | "komunitas">("semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedDirectUser, setSelectedDirectUser] = useState<RegisteredUserItem | null>(null);
  const [selectedGroupRoom, setSelectedGroupRoom] = useState<GrupChatRoom | null>(null);
  const [showNewChatSelector, setShowNewChatSelector] = useState(false);

  // Modal State untuk Grup Kegiatan
  const [isCreateGrupModalOpen, setIsCreateGrupModalOpen] = useState(false);
  const [managingMembersRoom, setManagingMembersRoom] = useState<GrupChatRoom | null>(null);
  const [deleteRoomTarget, setDeleteRoomTarget] = useState<GrupChatRoom | null>(null);
  const [isDeletingRoom, setIsDeletingRoom] = useState(false);

  const canManage = isSuperAdmin || isAdminPusat || canManageGrupKegiatan;

  const kegiatanRoomsCount = rooms.filter((r) => r.is_kegiatan || r.jenis === "kegiatan").length;
  const komunitasRoomsCount = rooms.filter((r) => !r.is_kegiatan && r.jenis !== "kegiatan").length;

  const totalUnreadDirect =
    ctxUnreadDirect > 0
      ? ctxUnreadDirect
      : conversations.reduce((acc, c) => acc + c.unreadCount, 0);
  const totalUnreadGroup = ctxUnreadGroup;

  const filteredConversations = conversations.filter((c) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      c.partnerName.toLowerCase().includes(q) ||
      c.lastMessage.toLowerCase().includes(q) ||
      c.partnerCommunity?.toLowerCase().includes(q)
    );
  });

  const filteredRooms = rooms
    .filter((r) => {
      if (grupFilterTab === "kegiatan") return r.is_kegiatan || r.jenis === "kegiatan";
      if (grupFilterTab === "komunitas") return !r.is_kegiatan && r.jenis !== "kegiatan";
      return true;
    })
    .filter((r) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        r.nama.toLowerCase().includes(q) ||
        r.kecamatan?.toLowerCase().includes(q) ||
        r.kelurahan?.toLowerCase().includes(q) ||
        r.jenis.toLowerCase().includes(q) ||
        r.creator_name?.toLowerCase().includes(q)
      );
    });

  const candidateCitizens = allUsers
    .filter((u) => u.id !== effectiveUserId)
    .filter((u) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        u.nama_lengkap.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.komunitas_list?.some((c) => c.nama.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      const aOnline = onlineUserIds.has(a.id) ? 1 : 0;
      const bOnline = onlineUserIds.has(b.id) ? 1 : 0;
      if (aOnline !== bOnline) {
        return bOnline - aOnline;
      }
      return a.nama_lengkap.localeCompare(b.nama_lengkap, "id-ID");
    });

  const onlineCandidatesCount = candidateCitizens.filter((u) =>
    onlineUserIds.has(u.id)
  ).length;

  const handleOpenDirectChatFromPartnerId = (partnerId: string) => {
    if (partnerId === JARIMAS_BOT_ID) {
      setSelectedDirectUser({
        id: JARIMAS_BOT_ID,
        nama_lengkap: JARIMAS_BOT_NAME,
        is_super_admin: false,
        created_at: new Date().toISOString(),
      });
      return;
    }

    const foundUser = allUsers.find((u) => u.id === partnerId);
    if (foundUser) {
      setSelectedDirectUser(foundUser);
    } else {
      const conv = conversations.find((c) => c.partnerId === partnerId);
      setSelectedDirectUser({
        id: partnerId,
        nama_lengkap: conv?.partnerName || "Warga Jarimas",
        avatar_url: conv?.partnerAvatar || null,
        is_super_admin: conv?.partnerRole === "Super Admin",
        created_at: new Date().toISOString(),
      });
    }
  };

  const handleDeleteKegiatanRoom = (e: React.MouseEvent, room: GrupChatRoom) => {
    e.stopPropagation();
    setDeleteRoomTarget(room);
  };

  const executeDeleteKegiatanRoom = async () => {
    if (!deleteRoomTarget) return;
    setIsDeletingRoom(true);
    try {
      const res = await deleteGrupKegiatan(deleteRoomTarget.id);
      if (res.success) {
        setDeleteRoomTarget(null);
        toast.add({
          title: "Grup Dihapus",
          description: res.message || `Grup "${deleteRoomTarget.nama}" berhasil dihapus.`,
          type: "success",
        });
        router.refresh();
      } else {
        toast.add({
          title: "Gagal Menghapus Grup",
          description: res.message || "Gagal menghapus grup kegiatan.",
          type: "error",
        });
      }
    } catch (err: any) {
      toast.add({
        title: "Terjadi Kesalahan",
        description: err?.message || "Terjadi kesalahan saat menghapus grup.",
        type: "error",
      });
    } finally {
      setIsDeletingRoom(false);
    }
  };

  const searchParams = useSearchParams();
  const urlGroupId = initialGroupId || searchParams.get("groupId") || searchParams.get("room");

  useEffect(() => {
    if (urlGroupId) {
      setSubTab("grup");
      const matched = rooms.find((r) => r.id === urlGroupId);
      if (matched) {
        setSelectedGroupRoom(matched);
        markGroupAsRead(matched.id);
        const validId = toValidUUID(matched.id);
        if (validId && validId !== matched.id) {
          markGroupAsRead(validId);
        }
      } else {
        getGroupMessages(urlGroupId).then((res) => {
          if (res.success && res.komunitas) {
            setSelectedGroupRoom({
              id: res.komunitas.id,
              nama: res.komunitas.nama || "Percakapan Grup Kegiatan",
              jenis: res.komunitas.jenis || "kegiatan",
              deskripsi: res.komunitas.deskripsi,
              is_kegiatan: true,
              jumlah_anggota: 1,
              is_member: true,
            } as GrupChatRoom);
          }
        });
      }
    }
  }, [urlGroupId, rooms]);

  useEffect(() => {
    if (!effectiveUserId) return;
    let channel: any = null;
    try {
      const supabase = createClient();
      channel = supabase
        .channel(`hub_percakapan_sync_${effectiveUserId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "anggota_komunitas",
            filter: `user_id=eq.${effectiveUserId}`,
          },
          () => {
            router.refresh();
          }
        )
        .subscribe();
    } catch (err) {
      console.warn("Realtime sync percakapan hub notice:", err);
    }

    return () => {
      if (channel) {
        try {
          const supabase = createClient();
          supabase.removeChannel(channel);
        } catch {
          // Cleanup
        }
      }
    };
  }, [effectiveUserId, router]);

  const handleOpenManageMembers = (e: React.MouseEvent, room: GrupChatRoom) => {
    e.stopPropagation();
    setManagingMembersRoom(room);
  };

  const handleNewGroupCreated = (newGroupId: string, newRoom?: GrupChatRoom) => {
    setSubTab("grup");
    router.refresh();

    if (newRoom) {
      setSelectedGroupRoom(newRoom);
    } else {
      const created = rooms.find((r) => r.id === newGroupId);
      if (created) {
        setSelectedGroupRoom(created);
      } else {
        setSelectedGroupRoom({
          id: newGroupId,
          nama: "Percakapan Grup Kegiatan",
          jenis: "kegiatan",
          is_kegiatan: true,
          jumlah_anggota: 1,
          is_member: true,
        } as GrupChatRoom);
      }
    }
  };

  const handleSelectGroupRoom = (room: GrupChatRoom) => {
    setSelectedGroupRoom(room);
    markGroupAsRead(room.id);
    const validId = toValidUUID(room.id);
    if (validId && validId !== room.id) {
      markGroupAsRead(validId);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. SUB-TABS (PERCAKAPAN PRIBADI VS PERCAKAPAN GRUP) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex rounded-lg bg-card p-1 border border-border gap-1 shadow-2xs">
          <button
            type="button"
            onClick={() => {
              setSubTab("pribadi");
              setShowNewChatSelector(false);
            }}
            className={`flex-1 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all cursor-pointer ${
              subTab === "pribadi"
                ? "bg-primary text-primary-foreground shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span>Percakapan Pribadi</span>
            {totalUnreadDirect > 0 && (
              <span className="rounded-full bg-secondary text-secondary-foreground px-1.5 py-0.2 text-[10px] font-mono font-bold animate-pulse">
                {totalUnreadDirect}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setSubTab("grup");
              setShowNewChatSelector(false);
            }}
            className={`flex-1 inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-all cursor-pointer ${
              subTab === "grup"
                ? "bg-primary text-primary-foreground shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground hover:bg-muted"
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Percakapan Grup</span>
            {totalUnreadGroup > 0 ? (
              <span className="rounded-full bg-rose-500 text-white px-1.5 py-0.2 text-[10px] font-mono font-bold shadow-xs animate-pulse">
                {totalUnreadGroup}
              </span>
            ) : rooms.length > 0 ? (
              <span className="rounded-full bg-primary-foreground/20 text-primary-foreground px-1.5 py-0.2 text-[10px] font-mono font-bold">
                {rooms.length}
              </span>
            ) : null}
          </button>
        </div>

        <div className="flex items-center gap-2 flex-1 sm:max-w-md justify-end">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                subTab === "pribadi"
                  ? "Cari kontak atau pesan..."
                  : "Cari grup posyandu/kegiatan..."
              }
              className="w-full min-h-[38px] rounded-lg border border-border bg-background pl-8.5 pr-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:border-primary transition-all"
            />
          </div>

          {(totalUnreadDirect > 0 || totalUnreadGroup > 0) && (
            <button
              type="button"
              onClick={async () => {
                await markAllMessagesAsRead();
                router.refresh();
              }}
              title="Bersihkan semua tanda belum dibaca"
              className="shrink-0 inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground hover:bg-muted transition-all cursor-pointer shadow-2xs"
            >
              <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
              <span className="hidden sm:inline">Bersihkan Notifikasi</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. KONTEN SUB-TAB AKTIF */}
      {subTab === "pribadi" ? (
        <PercakapanPribadiTab
          currentUserId={effectiveUserId}
          showNewChatSelector={showNewChatSelector}
          onToggleNewChatSelector={() => setShowNewChatSelector(!showNewChatSelector)}
          candidateCitizens={candidateCitizens}
          onlineCandidatesCount={onlineCandidatesCount}
          onlineUserIds={onlineUserIds}
          isUserOnline={isUserOnline}
          filteredConversations={filteredConversations}
          onSelectDirectUser={(citizen) => {
            setSelectedDirectUser(citizen);
            setShowNewChatSelector(false);
          }}
          onOpenDirectChatFromPartnerId={handleOpenDirectChatFromPartnerId}
        />
      ) : (
        <PercakapanGrupTab
          canManage={canManage}
          currentUserId={effectiveUserId}
          isSuperAdmin={isSuperAdmin}
          isAdminPusat={isAdminPusat}
          grupFilterTab={grupFilterTab}
          onChangeGrupFilterTab={setGrupFilterTab}
          totalRoomsCount={rooms.length}
          kegiatanRoomsCount={kegiatanRoomsCount}
          komunitasRoomsCount={komunitasRoomsCount}
          filteredRooms={filteredRooms}
          groupUnreadCounts={groupUnreadCounts}
          onOpenCreateModal={() => setIsCreateGrupModalOpen(true)}
          onSelectGroupRoom={handleSelectGroupRoom}
          onOpenManageMembers={handleOpenManageMembers}
          onDeleteKegiatanRoom={handleDeleteKegiatanRoom}
        />
      )}

      {/* 3. MODALS */}
      <ChatDrawerModal
        isOpen={!!selectedDirectUser}
        onClose={() => setSelectedDirectUser(null)}
        targetUser={selectedDirectUser}
        currentUserId={effectiveUserId}
      />

      <GroupChatModal
        isOpen={!!selectedGroupRoom}
        onClose={() => setSelectedGroupRoom(null)}
        room={selectedGroupRoom}
        currentUserId={effectiveUserId}
        allUsers={allUsers}
        canManage={canManage}
      />

      <CreateGrupKegiatanModal
        isOpen={isCreateGrupModalOpen}
        onClose={() => setIsCreateGrupModalOpen(false)}
        allUsers={allUsers}
        currentUserId={effectiveUserId}
        onGroupCreated={handleNewGroupCreated}
      />

      <ManageGrupMembersModal
        isOpen={!!managingMembersRoom}
        onClose={() => setManagingMembersRoom(null)}
        room={managingMembersRoom}
        allUsers={allUsers}
        canManage={canManage}
        currentUserId={effectiveUserId}
        onMembersUpdated={() => router.refresh()}
      />

      <ConfirmDialog
        open={Boolean(deleteRoomTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteRoomTarget(null);
        }}
        title="Hapus Grup Percakapan?"
        description={
          deleteRoomTarget
            ? `Apakah Anda yakin ingin menghapus grup percakapan kegiatan "${deleteRoomTarget.nama}"? Seluruh riwayat obrolan di grup ini akan dihapus permanen.`
            : ""
        }
        confirmLabel="Ya, Hapus Grup"
        variant="destructive"
        isLoading={isDeletingRoom}
        onConfirm={executeDeleteKegiatanRoom}
      />
    </div>
  );
}
