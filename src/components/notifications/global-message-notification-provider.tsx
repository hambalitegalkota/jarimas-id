"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { toValidUUID } from "@/lib/utils";
import {
  getUnreadMessagesSummary,
  getUserProfileForChat,
  sendPrivateMessage,
  markConversationAsRead,
  markAllMessagesAsReadAction,
  getGroupMessageNotificationInfo,
  sendGroupMessage,
} from "@/app/actions/pertemanan";
import {
  playNotificationChime,
  triggerNotificationHaptics,
  startTabTitleFlash,
  stopTabTitleFlash,
} from "@/lib/notification-sound";
import type {
  IncomingMessageNotificationItem,
  RegisteredUserItem,
  PesanPribadi,
  PesanGrup,
  GrupChatRoom,
} from "@/types/database";
import { JARIMAS_BOT_ID } from "@/types/database";
import { FloatingMessageNotificationBanner } from "./floating-message-notification-banner";
import { FloatingUnreadDock } from "./floating-unread-dock";
import { ChatDrawerModal } from "@/components/warga/chat-drawer-modal";
import { GroupChatModal } from "@/components/kabar/group-chat-modal";
import { UnreadMessagesModal } from "./unread-messages-modal";

interface GlobalMessageNotificationContextType {
  currentUserId: string | null;
  totalUnreadCount: number;
  totalUnreadDirect: number;
  totalUnreadGroup: number;
  groupUnreadCounts: Record<string, number>;
  activeNotification: IncomingMessageNotificationItem | null;
  unreadList: IncomingMessageNotificationItem[];
  isMuted: boolean;
  isPillDismissed: boolean;
  isChatDrawerOpen: boolean;
  activeChatTarget: RegisteredUserItem | null;
  isGroupChatOpen: boolean;
  activeGroupRoom: GrupChatRoom | null;
  onlineUserIds: Set<string>;
  totalOnlineCount: number;
  isUserOnline: (userId: string) => boolean;
  openChatWithUser: (userOrId: RegisteredUserItem | string) => Promise<void>;
  closeChatDrawer: () => void;
  openGroupChat: (roomOrId: GrupChatRoom | string) => Promise<void>;
  closeGroupChat: () => void;
  markGroupAsRead: (groupId: string) => void;
  dismissActiveNotification: () => void;
  quickReplyToActive: (replyText: string) => Promise<{ success: boolean; message?: string }>;
  toggleMute: () => void;
  refreshUnreadCount: () => Promise<void>;
  restoreBannerFromPill: () => void;
  dismissPill: () => void;
  markAllMessagesAsRead: () => Promise<void>;
  isUnreadModalOpen: boolean;
  openUnreadModal: () => void;
  closeUnreadModal: () => void;
  openLatestUnreadConversation: () => void;
}

const GlobalMessageNotificationContext =
  createContext<GlobalMessageNotificationContextType | null>(null);

export function useGlobalMessageNotification() {
  const context = useContext(GlobalMessageNotificationContext);
  if (!context) {
    throw new Error(
      "useGlobalMessageNotification must be used within GlobalMessageNotificationProvider"
    );
  }
  return context;
}

export function useOptionalGlobalMessageNotification() {
  return useContext(GlobalMessageNotificationContext);
}

function getStoredGroupLastRead(userId: string): Record<string, string> {
  if (typeof window === "undefined" || !userId) return {};
  const map: Record<string, string> = {};
  try {
    const prefix = `jarimas_group_last_read_${userId}_`;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(prefix)) {
        const groupId = key.slice(prefix.length);
        const val = localStorage.getItem(key);
        if (val) map[groupId] = val;
      }
    }
  } catch {}
  return map;
}

export function GlobalMessageNotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isMaintenancePage = pathname?.startsWith("/maintenance");

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [totalUnreadCount, setTotalUnreadCount] = useState<number>(0);
  const [totalUnreadDirect, setTotalUnreadDirect] = useState<number>(0);
  const [totalUnreadGroup, setTotalUnreadGroup] = useState<number>(0);
  const [groupUnreadCounts, setGroupUnreadCounts] = useState<Record<string, number>>({});
  const [unreadList, setUnreadList] = useState<IncomingMessageNotificationItem[]>([]);
  const [activeNotification, setActiveNotification] =
    useState<IncomingMessageNotificationItem | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [isPillDismissed, setIsPillDismissed] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return sessionStorage.getItem("jarimas_unread_dock_dismissed") === "true";
    }
    return false;
  });

  // Realtime Active Online Users State
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  // Global Chat Modal State (Direct 1-on-1)
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState(false);
  const [activeChatTarget, setActiveChatTarget] = useState<RegisteredUserItem | null>(null);
  const lastSyncedPathRef = useRef<string | null>(null);

  // Global Group Chat Modal State
  const [isGroupChatOpen, setIsGroupChatOpen] = useState(false);
  const [activeGroupRoom, setActiveGroupRoom] = useState<GrupChatRoom | null>(null);
  const [isUnreadModalOpen, setIsUnreadModalOpen] = useState(false);

  const activeChatTargetRef = useRef<RegisteredUserItem | null>(null);
  const isChatDrawerOpenRef = useRef<boolean>(false);
  const activeGroupRoomRef = useRef<GrupChatRoom | null>(null);
  const isGroupChatOpenRef = useRef<boolean>(false);
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const memberGroupIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedMemberGroupsRef = useRef<boolean>(false);

  activeChatTargetRef.current = activeChatTarget;
  isChatDrawerOpenRef.current = isChatDrawerOpen;
  activeGroupRoomRef.current = activeGroupRoom;
  isGroupChatOpenRef.current = isGroupChatOpen;

  // Load mute preference from localStorage
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedMute = localStorage.getItem("jarimas_notif_muted");
      if (savedMute === "true") {
        setIsMuted(true);
      }
    }
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        localStorage.setItem("jarimas_notif_muted", String(next));
      }
      return next;
    });
  }, []);

  // Fetch unread messages summary from server (Direct + Group)
  const refreshUnreadCount = useCallback(async () => {
    try {
      const lastReadMap = currentUserId ? getStoredGroupLastRead(currentUserId) : {};
      const res = await getUnreadMessagesSummary(lastReadMap);
      if (res.success) {
        setTotalUnreadCount(res.totalUnread);
        setTotalUnreadDirect(res.totalUnreadDirect || 0);
        setTotalUnreadGroup(res.totalUnreadGroup || 0);
        setGroupUnreadCounts(res.groupUnreadCounts || {});
        setUnreadList(res.unreadList || []);
        if (Array.isArray(res.memberGroupIds)) {
          memberGroupIdsRef.current = new Set(res.memberGroupIds);
          hasLoadedMemberGroupsRef.current = true;
        }
        if (res.currentUserId) {
          setCurrentUserId(res.currentUserId);
        } else if (res.currentUserId === null) {
          memberGroupIdsRef.current = new Set();
          hasLoadedMemberGroupsRef.current = false;
          setCurrentUserId(null);
        }
        if (res.totalUnread === 0) {
          stopTabTitleFlash();
        }
      }
    } catch (err) {
      console.warn("Gagal merefresh notifikasi pesan:", err);
    }
  }, [currentUserId]);

  // Mark a group's messages as read
  const markGroupAsRead = useCallback(
    (groupId: string) => {
      if (!groupId || !currentUserId) return;
      const validId = toValidUUID(groupId);
      if (typeof window !== "undefined") {
        const nowIso = new Date().toISOString();
        localStorage.setItem(`jarimas_group_last_read_${currentUserId}_${groupId}`, nowIso);
        if (validId && validId !== groupId) {
          localStorage.setItem(`jarimas_group_last_read_${currentUserId}_${validId}`, nowIso);
        }
      }
      setGroupUnreadCounts((prev) => {
        const count = prev[groupId] || (validId ? prev[validId] : 0) || 0;
        if (count <= 0) return prev;
        const next = { ...prev };
        delete next[groupId];
        if (validId) delete next[validId];
        setTotalUnreadGroup((g) => Math.max(0, g - count));
        setTotalUnreadCount((t) => Math.max(0, t - count));
        setUnreadList((list) =>
          list.filter((item) => !(item.isGroup && (item.groupId === groupId || item.groupId === validId)))
        );
        return next;
      });

      if (broadcastChannelRef.current) {
        try {
          broadcastChannelRef.current.postMessage({ type: "REFRESH_UNREAD" });
        } catch {}
      }
    },
    [currentUserId]
  );

  // Handle incoming private message trigger
  const handleIncomingMessage = useCallback(
    async (newMsg: PesanPribadi) => {
      // Ignore if sent by self
      if (newMsg.sender_id === currentUserId) return;

      // If user is currently looking at this specific chat drawer, don't show floating banner
      if (
        isChatDrawerOpenRef.current &&
        activeChatTargetRef.current?.id === newMsg.sender_id
      ) {
        refreshUnreadCount();
        return;
      }

      // Play alert chime and haptics
      playNotificationChime(isMuted);
      triggerNotificationHaptics();

      // Fetch sender profile details for rich notification
      let senderInfo: RegisteredUserItem | null = null;
      try {
        const userRes = await getUserProfileForChat(newMsg.sender_id);
        if (userRes.success && userRes.user) {
          senderInfo = userRes.user;
        }
      } catch (err) {
        console.warn("Gagal memuat profil pengirim:", err);
      }

      const senderName =
        senderInfo?.nama_lengkap ||
        (newMsg.sender_id === "00000000-0000-0000-0000-000000000001"
          ? "Jarimas"
          : "Warga Jarimas");

      const senderRole =
        senderInfo?.komunitas_list?.[0]
          ? `${senderInfo.komunitas_list[0].peran} ${senderInfo.komunitas_list[0].nama}`
          : senderInfo?.id === "00000000-0000-0000-0000-000000000001"
          ? "Pusat Layanan Warga"
          : "Warga";

      const notifItem: IncomingMessageNotificationItem = {
        id: newMsg.id,
        senderId: newMsg.sender_id,
        senderName,
        senderAvatar: senderInfo?.avatar_url || null,
        senderRole,
        senderCommunity: senderInfo?.komunitas_list?.[0]?.nama,
        pesan: newMsg.pesan,
        createdAt: newMsg.created_at || new Date().toISOString(),
        isGroup: false,
        partnerUser: senderInfo || {
          id: newMsg.sender_id,
          nama_lengkap: senderName,
          avatar_url: null,
          is_super_admin: false,
          created_at: new Date().toISOString(),
        },
      };

      setActiveNotification(notifItem);
      setIsPillDismissed(false);
      setTotalUnreadCount((prev) => prev + 1);
      setTotalUnreadDirect((prev) => prev + 1);
      setUnreadList((prev) => [notifItem, ...prev]);

      // Flash browser tab title to alert user
      startTabTitleFlash(senderName, totalUnreadCount + 1);
    },
    [currentUserId, isMuted, totalUnreadCount, refreshUnreadCount]
  );

  // Handle incoming group message trigger
  const handleIncomingGroupMessage = useCallback(
    async (newMsg: PesanGrup) => {
      // Ignore if sent by self
      if (newMsg.user_id === currentUserId) return;

      // Hindari pemanggilan Server Action jika user bukan anggota komunitas grup terkait
      if (
        hasLoadedMemberGroupsRef.current &&
        !memberGroupIdsRef.current.has(newMsg.komunitas_id)
      ) {
        return;
      }

      // If user is currently looking at this specific group modal, don't show floating banner
      if (
        isGroupChatOpenRef.current &&
        activeGroupRoomRef.current?.id === newMsg.komunitas_id
      ) {
        markGroupAsRead(newMsg.komunitas_id);
        return;
      }

      // Fetch group details & verify membership
      let info: any = null;
      try {
        const infoRes = await getGroupMessageNotificationInfo(newMsg.komunitas_id, newMsg.user_id);
        if (infoRes.success && infoRes.isMember) {
          info = infoRes;
        }
      } catch (err) {
        console.warn("Gagal memuat info grup:", err);
      }

      if (!info) return; // Not member of this group

      // Play alert chime and haptics
      playNotificationChime(isMuted);
      triggerNotificationHaptics();

      const notifItem: IncomingMessageNotificationItem = {
        id: newMsg.id,
        senderId: newMsg.user_id,
        senderName: info.senderName,
        senderAvatar: info.senderAvatar,
        senderRole: info.senderRole,
        senderCommunity: info.groupName,
        pesan: newMsg.pesan,
        createdAt: newMsg.created_at || new Date().toISOString(),
        isGroup: true,
        groupId: newMsg.komunitas_id,
        groupName: info.groupName,
        groupType: info.groupJenis,
      };

      setActiveNotification(notifItem);
      setIsPillDismissed(false);
      setTotalUnreadCount((prev) => prev + 1);
      setTotalUnreadGroup((prev) => prev + 1);
      setGroupUnreadCounts((prev) => ({
        ...prev,
        [newMsg.komunitas_id]: (prev[newMsg.komunitas_id] || 0) + 1,
      }));
      setUnreadList((prev) => [notifItem, ...prev]);

      // Flash browser tab title to alert user
      startTabTitleFlash(info.groupName || info.senderName, totalUnreadCount + 1);
    },
    [currentUserId, isMuted, totalUnreadCount, markGroupAsRead]
  );

  // Inisialisasi Auth & Supabase Realtime Listener
  useEffect(() => {
    if (isMaintenancePage) return;
    let channel: any = null;
    let presenceChannel: any = null;
    let authSub: any = null;
    let isMounted = true;

    async function init() {
      try {
        const supabase = createClient();

        // 1. Ambil user saat ini
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (isMounted) {
          if (user) {
            setCurrentUserId(user.id);
            refreshUnreadCount();
          } else {
            // Fallback ke pemeriksaan sesi server jika sesi browser belum tersinkron (mis. setelah login Server Action)
            refreshUnreadCount();
          }
        }

        // 2. Listen ke perubahan auth login/logout
        const authListener = supabase.auth.onAuthStateChange(
          async (_event, session) => {
            if (!isMounted) return;
            if (session?.user) {
              setCurrentUserId(session.user.id);
              refreshUnreadCount();
            } else {
              setCurrentUserId(null);
              setTotalUnreadCount(0);
              setTotalUnreadDirect(0);
              setTotalUnreadGroup(0);
              setGroupUnreadCounts({});
              setUnreadList([]);
              setActiveNotification(null);
              setOnlineUserIds(new Set());
              stopTabTitleFlash();
            }
          }
        );
        authSub = authListener.data.subscription;

        // 3. Supabase Realtime Subscription untuk pesan pribadi & pesan grup (hemat egress dengan filter spesifik)
        if (user) {
          channel = supabase
            .channel(`global_message_notifications_${user.id}`)
            .on(
              "postgres_changes",
              {
                event: "INSERT",
                schema: "public",
                table: "pesan_pribadi",
                filter: `receiver_id=eq.${user.id}`,
              },
              (payload: any) => {
                const newMsg = payload.new as PesanPribadi;
                if (newMsg && newMsg.receiver_id === user.id) {
                  handleIncomingMessage(newMsg);
                }
              }
            )
            .on(
              "postgres_changes",
              {
                event: "UPDATE",
                schema: "public",
                table: "pesan_pribadi",
                filter: `receiver_id=eq.${user.id}`,
              },
              (payload: any) => {
                const updatedMsg = payload.new as PesanPribadi;
                if (updatedMsg && updatedMsg.receiver_id === user.id) {
                  refreshUnreadCount();
                }
              }
            )
            .on(
              "postgres_changes",
              {
                event: "INSERT",
                schema: "public",
                table: "pesan_grup",
              },
              (payload: any) => {
                const newGroupMsg = payload.new as PesanGrup;
                if (newGroupMsg) {
                  handleIncomingGroupMessage(newGroupMsg);
                }
              }
            )
            .subscribe();

          // Realtime Presence ("online_citizens_presence") dinonaktifkan untuk menghemat Egress & Log Ingestion Supabase
        }
      } catch (err) {
        console.warn("Realtime notification initialization error:", err);
      }
    }

    init();

    // 5. Polling sinkronisasi cadangan saat tab aktif (5 menit untuk hemat request)
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && !document.hidden && currentUserId) {
        refreshUnreadCount();
      }
    }, 300000);

    // 6. Cross-tab Broadcast Channel synchronization
    let broadcastChannel: BroadcastChannel | null = null;
    if (typeof window !== "undefined" && "BroadcastChannel" in window) {
      try {
        broadcastChannel = new BroadcastChannel("jarimas_unread_sync");
        broadcastChannelRef.current = broadcastChannel;
        broadcastChannel.onmessage = (event) => {
          if (event.data?.type === "REFRESH_UNREAD") {
            refreshUnreadCount();
          }
        };
      } catch {
        // Fallback
      }
    }

    // 7. Visibility change handler
    const handleVisibilityChange = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        refreshUnreadCount();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      isMounted = false;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (authSub) authSub.unsubscribe();
      if (channel) channel.unsubscribe();
      if (presenceChannel) presenceChannel.unsubscribe();
      if (broadcastChannel) broadcastChannel.close();
    };
  }, [handleIncomingMessage, handleIncomingGroupMessage, refreshUnreadCount, currentUserId]);

  // Sinkronkan ulang sesi & jumlah pesan belum dibaca saat berpindah rute (mis. pasca-login Server Action)
  useEffect(() => {
    if (isMaintenancePage) return;
    if (lastSyncedPathRef.current === null) {
      lastSyncedPathRef.current = pathname;
      return;
    }
    if (lastSyncedPathRef.current !== pathname) {
      lastSyncedPathRef.current = pathname;
      refreshUnreadCount();
    }
  }, [pathname, isMaintenancePage, refreshUnreadCount]);

  const dismissActiveNotification = useCallback(() => {
    setActiveNotification(null);
  }, []);

  // Quick reply from floating notification banner (Direct or Group)
  const quickReplyToActive = useCallback(
    async (replyText: string) => {
      if (!activeNotification || !replyText.trim()) {
        return { success: false, message: "Pesan tidak boleh kosong." };
      }

      if (activeNotification.isGroup && activeNotification.groupId) {
        const res = await sendGroupMessage({
          komunitasId: activeNotification.groupId,
          pesan: replyText.trim(),
        });
        if (res.success) {
          markGroupAsRead(activeNotification.groupId);
          refreshUnreadCount();
        }
        return res;
      } else {
        const res = await sendPrivateMessage({
          receiverId: activeNotification.senderId,
          pesan: replyText.trim(),
        });
        if (res.success) {
          markConversationAsRead(activeNotification.senderId);
          refreshUnreadCount();
        }
        return res;
      }
    },
    [activeNotification, markGroupAsRead, refreshUnreadCount]
  );

  const totalOnlineCount = onlineUserIds.size;

  const isUserOnline = useCallback(
    (userId: string) => {
      if (!userId) return false;
      if (userId === JARIMAS_BOT_ID) return true;
      return onlineUserIds.has(userId);
    },
    [onlineUserIds]
  );

  // Direct chat opener
  const openChatWithUser = useCallback(
    async (userOrId: RegisteredUserItem | string) => {
      dismissActiveNotification();

      if (typeof userOrId === "string") {
        try {
          const res = await getUserProfileForChat(userOrId);
          if (res.success && res.user) {
            setActiveChatTarget(res.user);
            setIsChatDrawerOpen(true);
            await markConversationAsRead(userOrId);
            refreshUnreadCount();
          }
        } catch (err) {
          console.warn("Gagal membuka chat drawer:", err);
        }
      } else {
        setActiveChatTarget(userOrId);
        setIsChatDrawerOpen(true);
        if (userOrId.id) {
          await markConversationAsRead(userOrId.id);
          refreshUnreadCount();
        }
      }
    },
    [dismissActiveNotification, refreshUnreadCount]
  );

  const closeChatDrawer = useCallback(() => {
    setIsChatDrawerOpen(false);
    setActiveChatTarget(null);
    refreshUnreadCount();
  }, [refreshUnreadCount]);

  // Group chat opener
  const openGroupChat = useCallback(
    async (roomOrId: GrupChatRoom | string) => {
      dismissActiveNotification();

      try {
        let room: GrupChatRoom | null = null;
        if (typeof roomOrId === "string") {
          const supabase = createClient();
          const validId = toValidUUID(roomOrId);
          const lookupIds = Array.from(new Set([roomOrId, validId].filter(Boolean)));
          const { data: dbKom } = await supabase
            .from("komunitas")
            .select("id, nama, jenis, deskripsi, logo_url, kecamatan, kelurahan, rw, rt, created_by")
            .in("id", lookupIds)
            .maybeSingle();

          if (dbKom) {
            room = {
              id: dbKom.id,
              nama: dbKom.nama,
              jenis: dbKom.jenis,
              deskripsi: dbKom.deskripsi,
              logo_url: dbKom.logo_url,
              kecamatan: dbKom.kecamatan,
              kelurahan: dbKom.kelurahan,
              rw: dbKom.rw,
              rt: dbKom.rt,
              jumlah_anggota: 1,
              is_kegiatan: dbKom.jenis === "kegiatan",
              created_by: dbKom.created_by,
            };
          }
        } else {
          room = roomOrId;
        }

        if (room) {
          setActiveGroupRoom(room);
          setIsGroupChatOpen(true);
          markGroupAsRead(room.id);
        }
      } catch (err) {
        console.warn("Gagal membuka grup chat:", err);
      }
    },
    [dismissActiveNotification, markGroupAsRead]
  );

  const closeGroupChat = useCallback(() => {
    if (activeGroupRoom) {
      markGroupAsRead(activeGroupRoom.id);
    }
    setIsGroupChatOpen(false);
    setActiveGroupRoom(null);
    refreshUnreadCount();
  }, [activeGroupRoom, markGroupAsRead, refreshUnreadCount]);

  const restoreBannerFromPill = useCallback(() => {
    if (unreadList.length > 0) {
      setActiveNotification(unreadList[0]);
      setIsPillDismissed(false);
    }
  }, [unreadList]);

    const markAllMessagesAsRead = useCallback(async () => {
    try {
      const res = await markAllMessagesAsReadAction();
      if (res.success) {
        const nowIso = res.readTimestamp;
        if (typeof window !== "undefined" && currentUserId) {
          (res.clearedGroupIds || []).forEach((gid) => {
            localStorage.setItem(`jarimas_group_last_read_${currentUserId}_${gid}`, nowIso);
          });
          sessionStorage.setItem("jarimas_unread_dock_dismissed", "true");
        }
        setTotalUnreadCount(0);
        setTotalUnreadDirect(0);
        setTotalUnreadGroup(0);
        setGroupUnreadCounts({});
        setUnreadList([]);
        setActiveNotification(null);
        setIsPillDismissed(true);
        stopTabTitleFlash();
      }
    } catch (e) {
      console.warn("Gagal membersihkan pesan:", e);
    }
  }, [currentUserId]);

  const dismissPill = useCallback(() => {
    setIsPillDismissed(true);
    if (typeof window !== "undefined") {
      sessionStorage.setItem("jarimas_unread_dock_dismissed", "true");
    }
  }, []);

  const openUnreadModal = useCallback(() => {
    setIsUnreadModalOpen(true);
  }, []);

  const closeUnreadModal = useCallback(() => {
    setIsUnreadModalOpen(false);
  }, []);

  const openLatestUnreadConversation = useCallback(() => {
    if (unreadList.length > 0) {
      // Periksa apakah hanya ada 1 percakapan unik
      const distinctKeys = new Set(
        unreadList.map((it) => (it.isGroup && it.groupId ? `group_${it.groupId}` : `direct_${it.senderId}`))
      );

      if (distinctKeys.size === 1) {
        const first = unreadList[0];
        if (first.isGroup && first.groupId) {
          openGroupChat(first.groupId);
        } else if (first.partnerUser) {
          openChatWithUser(first.partnerUser);
        } else if (first.senderId) {
          openChatWithUser(first.senderId);
        } else {
          openUnreadModal();
        }
      } else {
        openUnreadModal();
      }
    } else if (totalUnreadCount > 0) {
      openUnreadModal();
    } else {
      if (typeof window !== "undefined") {
        window.location.href = "/kabar?tab=percakapan";
      }
    }
  }, [unreadList, totalUnreadCount, openGroupChat, openChatWithUser, openUnreadModal]);

  return (
    <GlobalMessageNotificationContext.Provider
      value={{
        currentUserId,
        totalUnreadCount,
        totalUnreadDirect,
        totalUnreadGroup,
        groupUnreadCounts,
        activeNotification,
        unreadList,
        isMuted,
        isPillDismissed,
        isChatDrawerOpen,
        activeChatTarget,
        isGroupChatOpen,
        activeGroupRoom,
        onlineUserIds,
        totalOnlineCount,
        isUserOnline,
        openChatWithUser,
        closeChatDrawer,
        openGroupChat,
        closeGroupChat,
        markGroupAsRead,
        dismissActiveNotification,
        quickReplyToActive,
        toggleMute,
        refreshUnreadCount,
        restoreBannerFromPill,
        dismissPill,
        markAllMessagesAsRead,
        isUnreadModalOpen,
        openUnreadModal,
        closeUnreadModal,
        openLatestUnreadConversation,
      }}
    >
      {children}

      {/* 1. Global Floating Incoming Message Banner (Direct or Group) */}
      {!isMaintenancePage && activeNotification && (
        <FloatingMessageNotificationBanner
          notification={activeNotification}
          isMuted={isMuted}
          onDismiss={dismissActiveNotification}
          onQuickReply={quickReplyToActive}
          onOpenFullChat={() => {
            if (activeNotification.isGroup && activeNotification.groupId) {
              openGroupChat(activeNotification.groupId);
            } else if (activeNotification.partnerUser) {
              openChatWithUser(activeNotification.partnerUser);
            } else {
              openChatWithUser(activeNotification.senderId);
            }
          }}
          onToggleMute={toggleMute}
        />
      )}

      {/* 2. Floating Unread Dock Pill (Untuk Direct Message maupun Percakapan Komunitas yang belum dibaca) */}
      {!isMaintenancePage && !activeNotification && totalUnreadCount > 0 && !isPillDismissed && (
        <FloatingUnreadDock
          unreadCount={totalUnreadCount}
          latestUnread={unreadList[0]}
          onClick={() => {
            const first = unreadList[0];
            if (first?.isGroup && first.groupId) {
              openGroupChat(first.groupId);
            } else if (first?.partnerUser) {
              openChatWithUser(first.partnerUser);
            } else if (first?.senderId) {
              openChatWithUser(first.senderId);
            } else {
              restoreBannerFromPill();
            }
          }}
          onDismiss={dismissPill}
          onMarkAllRead={markAllMessagesAsRead}
        />
      )}

      {/* 3. Global Integrated Chat Modal (Direct 1-on-1, Accessible from any page!) */}
      {!isMaintenancePage && isChatDrawerOpen && activeChatTarget && (
        <ChatDrawerModal
          isOpen={isChatDrawerOpen}
          onClose={closeChatDrawer}
          targetUser={activeChatTarget}
          currentUserId={currentUserId}
        />
      )}

      {/* 4. Global Integrated Group Chat Modal (Accessible from any page!) */}
      {!isMaintenancePage && isGroupChatOpen && activeGroupRoom && (
        <GroupChatModal
          isOpen={isGroupChatOpen}
          onClose={closeGroupChat}
          room={activeGroupRoom}
          currentUserId={currentUserId}
        />
      )}

      {/* 5. Global Integrated Unread Messages Modal (Buka pesan via notifikasi navigasi) */}
      {!isMaintenancePage && (
        <UnreadMessagesModal
          isOpen={isUnreadModalOpen}
          onClose={closeUnreadModal}
          unreadCount={totalUnreadCount}
          unreadList={unreadList}
          isUserOnline={isUserOnline}
          onOpenDirectChat={openChatWithUser}
          onOpenGroupChat={openGroupChat}
          onMarkAllRead={markAllMessagesAsRead}
        />
      )}
    </GlobalMessageNotificationContext.Provider>
  );
}
