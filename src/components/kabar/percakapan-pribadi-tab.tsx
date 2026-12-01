"use client";

import { MessageSquare, Plus, MessageCircle } from "lucide-react";
import { TanyaAdminButton } from "@/components/warga/tanya-admin-button";
import type { RecentConversationItem, RegisteredUserItem } from "@/types/database";

interface PercakapanPribadiTabProps {
  currentUserId: string | null;
  showNewChatSelector: boolean;
  onToggleNewChatSelector: () => void;
  candidateCitizens: RegisteredUserItem[];
  onlineCandidatesCount: number;
  onlineUserIds: Set<string>;
  isUserOnline: (userId: string) => boolean;
  filteredConversations: RecentConversationItem[];
  onSelectDirectUser: (user: RegisteredUserItem) => void;
  onOpenDirectChatFromPartnerId: (partnerId: string) => void;
}

export function PercakapanPribadiTab({
  currentUserId,
  showNewChatSelector,
  onToggleNewChatSelector,
  candidateCitizens,
  onlineCandidatesCount,
  onlineUserIds,
  isUserOnline,
  filteredConversations,
  onSelectDirectUser,
  onOpenDirectChatFromPartnerId,
}: PercakapanPribadiTabProps) {
  return (
    <div className="space-y-3">
      {/* Quick Action: Mulai Chat Baru */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 sm:p-4 rounded-lg bg-card border border-border shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold shadow-2xs">
            <MessageCircle className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-xs sm:text-sm font-bold text-foreground">
              Ingin Memulai Obrolan Baru?
            </h4>
            <p className="text-2xs sm:text-xs text-muted-foreground">
              Kirim pesan pribadi langsung ke tetangga, kader posyandu, pengurus RT/RW, atau Tanya Admin Pusat.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <TanyaAdminButton currentUserId={currentUserId} showTextOnMobile={true} />
          <button
            type="button"
            onClick={onToggleNewChatSelector}
            className="inline-flex min-h-[36px] sm:min-h-[40px] items-center gap-1.5 rounded-lg bg-primary hover:bg-primary-hover px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-all active:scale-95 cursor-pointer shadow-xs shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{showNewChatSelector ? "Tutup" : "Pilih Kontak"}</span>
          </button>
        </div>
      </div>

      {/* New Chat Contact Selector Grid */}
      {showNewChatSelector && (
        <div className="p-3 sm:p-4 rounded-lg border border-primary/30 bg-card space-y-3 shadow-sm animate-in fade-in slide-in-from-top-1">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                PILIH WARGA / KADER UNTUK MEMULAI CHAT
              </span>
              {onlineCandidatesCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 border border-primary/20 px-2 py-0.5 text-2xs font-semibold text-primary shadow-2xs">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-primary" />
                  </span>
                  <span>{onlineCandidatesCount} Aktif di Web</span>
                </span>
              )}
            </div>
            <span className="text-2xs font-medium text-muted-foreground">
              {candidateCitizens.length} Kontak Tersedia
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-80 overflow-y-auto pr-1">
            {candidateCitizens.map((citizen) => {
              const isOnline = onlineUserIds.has(citizen.id);
              const initial = (citizen.nama_lengkap || "W")[0].toUpperCase();

              return (
                <button
                  key={citizen.id}
                  type="button"
                  onClick={() => onSelectDirectUser(citizen)}
                  className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border hover:border-primary/50 bg-background hover:bg-muted/50 transition-all cursor-pointer text-left group"
                >
                  <div className="relative shrink-0">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-xs shadow-2xs">
                      {citizen.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={citizen.avatar_url}
                          alt={citizen.nama_lengkap}
                          className="h-full w-full rounded-lg object-cover"
                        />
                      ) : (
                        <span>{initial}</span>
                      )}
                    </div>
                    {isOnline && (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5">
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary border border-background" />
                      </span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <span className="text-xs font-bold text-foreground group-hover:text-primary truncate block">
                      {citizen.nama_lengkap}
                    </span>
                    <span className="text-2xs text-muted-foreground truncate block">
                      {citizen.komunitas_list && citizen.komunitas_list.length > 0
                        ? citizen.komunitas_list[0].nama
                        : citizen.email || "Warga Jarimas"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Direct Chat Conversations Feed */}
      {filteredConversations.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-6 sm:p-8 text-center space-y-2.5">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div className="space-y-0.5 max-w-sm mx-auto">
            <h4 className="text-xs sm:text-sm font-bold text-foreground">
              Belum Ada Riwayat Percakapan
            </h4>
            <p className="text-2xs sm:text-xs text-muted-foreground">
              Gunakan tombol &quot;Pilih Kontak&quot; di atas untuk memulai obrolan dengan tetangga atau kader.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          {filteredConversations.map((c) => {
            const isPartnerOnline = isUserOnline(c.partnerId);
            const initial = (c.partnerName || "W")[0].toUpperCase();
            const timeStr = new Date(c.lastMessageAt).toLocaleDateString("id-ID", {
              hour: "2-digit",
              minute: "2-digit",
              day: "numeric",
              month: "short",
            });

            return (
              <button
                key={c.partnerId}
                type="button"
                onClick={() => onOpenDirectChatFromPartnerId(c.partnerId)}
                className="w-full flex items-center justify-between p-3 rounded-lg border border-border hover:border-primary/40 bg-card hover:bg-muted/40 transition-all cursor-pointer text-left shadow-2xs group"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="relative shrink-0">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold text-sm shadow-2xs border border-primary/20">
                      {c.partnerAvatar ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={c.partnerAvatar}
                          alt={c.partnerName}
                          className="h-full w-full rounded-lg object-cover"
                        />
                      ) : (
                        <span>{initial}</span>
                      )}
                    </div>

                    {isPartnerOnline ? (
                      <span className="absolute -bottom-0.5 -right-0.5 flex h-3 w-3">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                        <span className="relative inline-flex rounded-full h-3 w-3 bg-primary border-2 border-background" />
                      </span>
                    ) : (
                      <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-muted-foreground/30 border border-background" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h4 className="text-xs sm:text-sm font-bold text-foreground truncate group-hover:text-primary transition-colors">
                          {c.partnerName}
                        </h4>
                        {isPartnerOnline && (
                          <span className="rounded-md bg-primary/10 border border-primary/20 px-1.5 py-0.2 text-[8px] font-bold text-primary shrink-0">
                            Online
                          </span>
                        )}
                      </div>
                      <span className="text-2xs text-muted-foreground font-mono shrink-0">
                        {timeStr}
                      </span>
                    </div>

                    <p className="text-xs text-muted-foreground truncate flex items-center gap-1">
                      {c.isLastMessageMine && (
                        <span className="text-primary font-semibold text-2xs">Anda:</span>
                      )}
                      <span className="truncate">{c.lastMessage}</span>
                    </p>
                  </div>
                </div>

                {c.unreadCount > 0 && (
                  <span className="ml-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground font-mono shadow-xs shrink-0 animate-pulse">
                    {c.unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
