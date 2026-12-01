"use client";

import {
  Users,
  Plus,
  HeartPulse,
  GraduationCap,
  Building2,
  Sparkles,
  UserPlus,
  ArrowRight,
  Trash2,
} from "lucide-react";
import { toValidUUID } from "@/lib/utils";
import type { GrupChatRoom } from "@/types/database";

interface PercakapanGrupTabProps {
  canManage: boolean;
  currentUserId: string | null;
  isSuperAdmin: boolean;
  isAdminPusat: boolean;
  grupFilterTab: "semua" | "kegiatan" | "komunitas";
  onChangeGrupFilterTab: (tab: "semua" | "kegiatan" | "komunitas") => void;
  totalRoomsCount: number;
  kegiatanRoomsCount: number;
  komunitasRoomsCount: number;
  filteredRooms: GrupChatRoom[];
  groupUnreadCounts: Record<string, number>;
  onOpenCreateModal: () => void;
  onSelectGroupRoom: (room: GrupChatRoom) => void;
  onOpenManageMembers: (e: React.MouseEvent, room: GrupChatRoom) => void;
  onDeleteKegiatanRoom: (e: React.MouseEvent, room: GrupChatRoom) => void;
}

export function PercakapanGrupTab({
  canManage,
  currentUserId,
  isSuperAdmin,
  isAdminPusat,
  grupFilterTab,
  onChangeGrupFilterTab,
  totalRoomsCount,
  kegiatanRoomsCount,
  komunitasRoomsCount,
  filteredRooms,
  groupUnreadCounts,
  onOpenCreateModal,
  onSelectGroupRoom,
  onOpenManageMembers,
  onDeleteKegiatanRoom,
}: PercakapanGrupTabProps) {
  return (
    <div className="space-y-3.5">
      {/* Banner Utama Buat Grup Kegiatan */}
      {canManage && (
        <div className="relative overflow-hidden rounded-lg border border-primary/20 bg-primary/5 p-4 sm:p-5 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground font-bold shadow-2xs">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h3 className="text-xs sm:text-sm font-bold text-foreground">
                    Percakapan Grup Kegiatan
                  </h3>
                  <span className="rounded-md bg-primary/10 text-primary border border-primary/20 px-1.5 py-0.2 text-2xs font-bold tracking-wider uppercase font-mono">
                    FORUM KEGIATAN &amp; WARGA
                  </span>
                </div>
                <p className="text-xs text-muted-foreground max-w-xl leading-relaxed">
                  Buat ruang percakapan kegiatan baru (penanganan stunting, posyandu, kelompok ronda, kegiatan warga, dll) dan undang anggota untuk koordinasi obrolan bersama.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenCreateModal}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-primary hover:bg-primary-hover px-4 py-2 text-xs sm:text-sm font-semibold text-primary-foreground shadow-xs active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>Buat Grup Baru</span>
            </button>
          </div>
        </div>
      )}

      {/* Filter Pills Kategori Grup */}
      <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
        <button
          type="button"
          onClick={() => onChangeGrupFilterTab("semua")}
          className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap border ${
            grupFilterTab === "semua"
              ? "bg-primary text-primary-foreground border-primary shadow-2xs font-bold"
              : "bg-card text-muted-foreground border-border hover:bg-muted"
          }`}
        >
          Semua Grup ({totalRoomsCount})
        </button>

        <button
          type="button"
          onClick={() => onChangeGrupFilterTab("kegiatan")}
          className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap border ${
            grupFilterTab === "kegiatan"
              ? "bg-primary text-primary-foreground border-primary shadow-2xs font-bold"
              : "bg-card text-muted-foreground border-border hover:bg-muted"
          }`}
        >
          <Sparkles className="h-3 w-3" />
          <span>Grup Kegiatan ({kegiatanRoomsCount})</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeGrupFilterTab("komunitas")}
          className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer whitespace-nowrap border ${
            grupFilterTab === "komunitas"
              ? "bg-primary text-primary-foreground border-primary shadow-2xs font-bold"
              : "bg-card text-muted-foreground border-border hover:bg-muted"
          }`}
        >
          <Building2 className="h-3 w-3" />
          <span>Grup Posyandu &amp; RT/RW ({komunitasRoomsCount})</span>
        </button>
      </div>

      {/* Group Card Grid */}
      {filteredRooms.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card p-6 sm:p-8 text-center space-y-2">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Users className="h-5 w-5" />
          </div>
          <div className="space-y-0.5 max-w-sm mx-auto">
            <h4 className="text-xs sm:text-sm font-bold text-foreground">
              Tidak Ada Grup yang Sesuai
            </h4>
            <p className="text-2xs sm:text-xs text-muted-foreground">
              {canManage
                ? "Klik tombol 'Buat Grup Baru' di atas untuk memulai koordinasi kegiatan."
                : "Coba kata kunci pencarian lain atau jelajahi komunitas Posyandu dan RT/RW."}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filteredRooms.map((room) => {
            const isKegiatan = room.is_kegiatan || room.jenis === "kegiatan";
            const validRoomUuid = toValidUUID(room.id);
            const roomUnread =
              groupUnreadCounts[room.id] ||
              (validRoomUuid ? groupUnreadCounts[validRoomUuid] : 0) ||
              0;

            return (
              <div
                key={room.id}
                onClick={() => onSelectGroupRoom(room)}
                className="flex flex-col justify-between p-3.5 rounded-lg border border-border bg-card hover:border-primary/40 hover:bg-muted/30 transition-all cursor-pointer text-left shadow-2xs group relative"
              >
                <div className="space-y-2.5 w-full">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {isKegiatan ? (
                        <span className="inline-flex items-center gap-1 rounded-md bg-secondary/15 border border-secondary/30 px-2 py-0.5 text-2xs font-bold text-secondary uppercase tracking-wide">
                          <Sparkles className="h-2.5 w-2.5" />
                          GRUP KEGIATAN
                        </span>
                      ) : (
                        <span className="rounded-md bg-muted border border-border px-1.5 py-0.5 text-2xs font-semibold text-muted-foreground uppercase">
                          {room.jenis.replace("_", " ")}
                        </span>
                      )}

                      {room.is_member && (
                        <span className="rounded-md bg-primary/10 border border-primary/20 px-1.5 py-0.5 text-2xs font-bold text-primary">
                          Tergabung
                        </span>
                      )}

                      {roomUnread > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-500 text-white px-2 py-0.5 text-2xs font-bold font-mono shadow-xs animate-pulse">
                          <span>{roomUnread} Pesan Baru</span>
                        </span>
                      )}
                    </div>

                    {isKegiatan &&
                      (isSuperAdmin ||
                        isAdminPusat ||
                        (Boolean(currentUserId) && room.created_by === currentUserId)) && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => onOpenManageMembers(e, room)}
                            title="Kelola & Tambah Anggota"
                            className="p-1 rounded-md bg-muted text-muted-foreground hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                          >
                            <UserPlus className="h-3 w-3" />
                          </button>

                          <button
                            type="button"
                            onClick={(e) => onDeleteKegiatanRoom(e, room)}
                            title="Hapus Grup Kegiatan"
                            className="p-1 rounded-md bg-muted text-muted-foreground hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                  </div>

                  <div className="flex items-start gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary font-bold shadow-2xs border border-primary/20">
                      {isKegiatan ? (
                        <Sparkles className="h-4 w-4" />
                      ) : room.jenis === "posyandu" ? (
                        <HeartPulse className="h-4 w-4" />
                      ) : room.jenis === "satuan_paud" ? (
                        <GraduationCap className="h-4 w-4" />
                      ) : (
                        <Building2 className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <h4 className="text-xs sm:text-sm font-bold text-foreground group-hover:text-primary transition-colors line-clamp-1">
                        {room.nama}
                      </h4>
                      <p className="text-2xs text-muted-foreground line-clamp-1">
                        {room.jumlah_anggota} Pengguna •{" "}
                        {room.creator_name
                          ? `Oleh ${room.creator_name}`
                          : room.kelurahan || "Kota Tegal"}
                      </p>
                    </div>
                  </div>

                  {room.deskripsi && (
                    <p className="text-2xs text-muted-foreground line-clamp-1 italic">
                      &quot;{room.deskripsi}&quot;
                    </p>
                  )}

                  <div className="p-2 rounded-md bg-muted/60 border border-border text-xs text-muted-foreground">
                    {room.last_message ? (
                      <p className="line-clamp-1">
                        <strong className="text-foreground font-semibold">
                          {room.last_message.sender_name}:
                        </strong>{" "}
                        {room.last_message.pesan}
                      </p>
                    ) : (
                      <span className="italic text-muted-foreground">
                        Belum ada pesan terbaru. Klik untuk memulai obrolan!
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-2 mt-2 flex items-center justify-between border-t border-border text-2xs">
                  <span className="font-semibold text-muted-foreground uppercase">
                    {isKegiatan ? "Forum Kegiatan" : "Forum Komunitas"}
                  </span>
                  <span className="font-bold text-primary group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-0.5">
                    Buka Obrolan <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
