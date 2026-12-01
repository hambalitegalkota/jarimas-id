"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import Link from "next/link";
import {
  MessageCircle,
  Globe,
  Users,
  Building2,
  Trash2,
  Loader2,
  MessageSquareOff,
} from "lucide-react";
import {
  toggleReaksiKabar,
  addKomentarKabar,
  deleteKabar,
  deleteKomentarKabar,
  toggleKomentarKabarStatus,
} from "@/app/actions/kabar";
import type { KabarItem, KomentarKabar } from "@/types/database";
import { cn, isAdminPusat, isSuperAdmin as checkIsSuperAdmin } from "@/lib/utils";
import { LoginPromptModal } from "@/components/kabar/login-prompt-modal";
import {
  KabarCommentsSection,
  formatKabarTimeAgo,
} from "@/components/kabar/kabar-comments-section";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { toast } from "@/components/ui/toast";

interface KabarCardProps {
  kabar: KabarItem;
  currentUserId?: string | null;
  isSuperAdmin?: boolean;
}

const AVAILABLE_REACTIONS = [
  { emoji: "❤️", label: "Suka" },
  { emoji: "👍", label: "Setuju" },
  { emoji: "🙏", label: "Terima Kasih" },
  { emoji: "😊", label: "Senang" },
];

export function KabarCard({
  kabar,
  currentUserId,
  isSuperAdmin = false,
}: KabarCardProps) {
  const [showComments, setShowComments] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentsDisabled, setCommentsDisabled] = useState(
    kabar.komentar_dinonaktifkan || false
  );
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    authorName: string;
  } | null>(null);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [userReaction, setUserReaction] = useState<string | null>(
    kabar.user_reaction || null
  );
  const [reactionCounts, setReactionCounts] = useState<Record<string, number>>(
    kabar.reaksi_counts || {}
  );
  const [totalReactions, setTotalReactions] = useState(kabar.jumlah_reaksi);
  const [comments, setComments] = useState(kabar.komentar_list || []);

  const commentInputRef = useRef<HTMLInputElement>(null);

  const [isPendingReaction, startReactionTransition] = useTransition();
  const [isPendingComment, startCommentTransition] = useTransition();
  const [isPendingDelete, startDeleteTransition] = useTransition();
  const [isPendingDeleteComment, startDeleteCommentTransition] = useTransition();
  const [isPendingToggleComments, startToggleCommentsTransition] = useTransition();
  const [confirmAction, setConfirmAction] = useState<
    | { type: "delete_post" }
    | { type: "delete_comment"; commentId: string }
    | { type: "toggle_comments"; newDisabled: boolean }
    | null
  >(null);

  useEffect(() => {
    if (kabar.komentar_list) {
      setComments(kabar.komentar_list);
    }
    if (kabar.reaksi_counts) {
      setReactionCounts(kabar.reaksi_counts);
    }
    if (typeof kabar.jumlah_reaksi === "number") {
      setTotalReactions(kabar.jumlah_reaksi);
    }
    if (kabar.user_reaction !== undefined) {
      setUserReaction(kabar.user_reaction || null);
    }
    if (kabar.komentar_dinonaktifkan !== undefined) {
      setCommentsDisabled(kabar.komentar_dinonaktifkan);
    }
  }, [kabar]);

  const isAuthor = currentUserId && kabar.user_id === currentUserId;
  const canManagePost = isAuthor || isSuperAdmin;
  const canDelete = isAuthor || isSuperAdmin;
  const authorName = kabar.profiles?.nama_lengkap || "Warga JARIMAS";
  const authorInitial = authorName.charAt(0).toUpperCase();
  const authorProfile = kabar.profiles as any;
  const authorUrl = authorProfile?.username
    ? `/u/${authorProfile.username}`
    : kabar.user_id
    ? `/u/${kabar.user_id}`
    : null;

  const handleReactionButtonClick = () => {
    if (!currentUserId) {
      setShowAuthModal(true);
      return;
    }
    setShowReactionPicker(!showReactionPicker);
  };

  const handleReactionClick = (emoji: string) => {
    if (!currentUserId) {
      setShowReactionPicker(false);
      setShowAuthModal(true);
      return;
    }
    setShowReactionPicker(false);
    startReactionTransition(async () => {
      const previousReaction = userReaction;
      const prevCounts = { ...reactionCounts };
      let newTotal = totalReactions;

      if (previousReaction === emoji) {
        setUserReaction(null);
        prevCounts[emoji] = Math.max(0, (prevCounts[emoji] || 1) - 1);
        newTotal = Math.max(0, newTotal - 1);
      } else {
        if (previousReaction && prevCounts[previousReaction]) {
          prevCounts[previousReaction] = Math.max(
            0,
            prevCounts[previousReaction] - 1
          );
        } else {
          newTotal += 1;
        }
        setUserReaction(emoji);
        prevCounts[emoji] = (prevCounts[emoji] || 0) + 1;
      }

      setUserReaction(previousReaction === emoji ? null : emoji);
      setReactionCounts(prevCounts);
      setTotalReactions(newTotal);

      const res = await toggleReaksiKabar(kabar.id, emoji);
      if (!res.success) {
        setUserReaction(previousReaction);
        setReactionCounts(kabar.reaksi_counts || {});
        setTotalReactions(kabar.jumlah_reaksi);
      }
    });
  };

  const handleReplyClick = (targetComment: KomentarKabar) => {
    if (!currentUserId) {
      setShowAuthModal(true);
      return;
    }
    if (commentsDisabled) return;

    const targetName = targetComment.profiles?.nama_lengkap || "Warga";
    setReplyingTo({
      id: targetComment.id,
      authorName: targetName,
    });
    if (!showComments) {
      setShowComments(true);
    }
    setTimeout(() => {
      commentInputRef.current?.focus();
    }, 50);
  };

  const handleCommentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) {
      setShowAuthModal(true);
      return;
    }
    if (commentsDisabled) {
      setCommentError("Komentar pada postingan ini telah dinonaktifkan.");
      return;
    }
    if (!commentText.trim()) return;

    const contentToSend = commentText.trim();
    const targetParentId = replyingTo?.id || null;

    setCommentError(null);
    setCommentText("");

    startCommentTransition(async () => {
      const res = await addKomentarKabar(
        kabar.id,
        contentToSend,
        "publik",
        targetParentId
      );
      if (res.success) {
        setCommentError(null);
        setReplyingTo(null);
        if (res.data) {
          setComments((prev) => [...prev, res.data!]);
        } else {
          setComments((prev) => [
            ...prev,
            {
              id: `temp-${Date.now()}`,
              kabar_id: kabar.id,
              user_id: currentUserId || "",
              konten: contentToSend,
              visibilitas: "publik",
              parent_id: targetParentId,
              created_at: new Date().toISOString(),
              profiles: {
                id: currentUserId || "",
                nama_lengkap: "Saya",
              },
            },
          ]);
        }
      } else {
        setCommentError(res.message || "Gagal mengirim komentar. Silakan coba lagi.");
        setCommentText(contentToSend);
      }
    });
  };

  const executeConfirmedAction = () => {
    if (!confirmAction) return;

    if (confirmAction.type === "delete_post") {
      startDeleteTransition(async () => {
        const res = await deleteKabar(kabar.id);
        setConfirmAction(null);
        if (res?.success === false) {
          toast.add({
            title: "Gagal Menghapus Kabar",
            description: res.message || "Gagal menghapus postingan kabar.",
            type: "error",
          });
        } else {
          toast.add({
            title: "Kabar Dihapus",
            description: "Postingan kabar berhasil dihapus.",
            type: "success",
          });
        }
      });
      return;
    }

    if (confirmAction.type === "delete_comment") {
      const { commentId } = confirmAction;
      startDeleteCommentTransition(async () => {
        const prevCommentsBackup = [...comments];
        setComments((prev) =>
          prev.filter((c) => c.id !== commentId && c.parent_id !== commentId)
        );
        setConfirmAction(null);

        const res = await deleteKomentarKabar(commentId, kabar.id);
        if (!res.success) {
          setComments(prevCommentsBackup);
          toast.add({
            title: "Gagal Menghapus Komentar",
            description: res.message,
            type: "error",
          });
        } else {
          toast.add({
            title: "Komentar Dihapus",
            description: "Komentar berhasil dihapus.",
            type: "success",
          });
        }
      });
      return;
    }

    if (confirmAction.type === "toggle_comments") {
      const { newDisabled } = confirmAction;
      startToggleCommentsTransition(async () => {
        setCommentsDisabled(newDisabled);
        setConfirmAction(null);
        const res = await toggleKomentarKabarStatus(kabar.id, newDisabled);
        if (!res.success) {
          setCommentsDisabled(!newDisabled);
          toast.add({
            title: "Gagal Mengubah Status Komentar",
            description: res.message,
            type: "error",
          });
        } else {
          toast.add({
            title: newDisabled ? "Komentar Dinonaktifkan" : "Komentar Diaktifkan",
            description: newDisabled
              ? "Pengguna lain tidak dapat mengirim komentar pada kabar ini."
              : "Komentar pada kabar ini telah dibuka kembali.",
            type: "info",
          });
        }
      });
    }
  };

  return (
    <article className="rounded-lg border border-border bg-card shadow-xs transition-all hover:border-primary/40 overflow-hidden">
      {/* Card Header: Author Info & Visibilitas */}
      <div className="flex items-start justify-between p-4 pb-2.5">
        <div className="flex items-center gap-3">
          {authorUrl ? (
            <Link
              href={authorUrl}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-sm font-bold text-primary hover:ring-2 hover:ring-primary/60 transition-all"
              title={`Buka profil ${authorName}`}
            >
              {authorInitial}
            </Link>
          ) : (
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10 text-sm font-bold text-primary">
              {authorInitial}
            </div>
          )}

          <div className="space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              {authorUrl ? (
                <Link
                  href={authorUrl}
                  className="text-sm sm:text-base font-bold text-foreground leading-tight hover:text-primary hover:underline transition-colors"
                  title={`Buka profil ${authorName}`}
                >
                  {authorName}
                </Link>
              ) : (
                <h3 className="text-sm sm:text-base font-bold text-foreground leading-tight">
                  {authorName}
                </h3>
              )}
              {checkIsSuperAdmin(kabar.profiles) ? (
                <span className="rounded-md bg-secondary/15 px-2 py-0.5 text-2xs font-bold text-secondary border border-secondary/30">
                  SUPER ADMIN
                </span>
              ) : isAdminPusat(kabar.profiles) ? (
                <span className="rounded-md bg-primary/15 px-2 py-0.5 text-2xs font-bold text-primary border border-primary/30">
                  ADMIN PUSAT
                </span>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-2xs font-medium text-muted-foreground">
              <span suppressHydrationWarning>
                {formatKabarTimeAgo(kabar.created_at)}
              </span>
              <span>•</span>

              <span className="inline-flex items-center gap-1 font-semibold">
                {kabar.visibilitas === "publik" && (
                  <>
                    <Globe className="h-3 w-3 text-primary" />
                    <span>Publik</span>
                  </>
                )}
                {kabar.visibilitas === "teman" && (
                  <>
                    <Users className="h-3 w-3 text-primary" />
                    <span>Teman</span>
                  </>
                )}
                {kabar.visibilitas === "komunitas" && (
                  <>
                    <Building2 className="h-3 w-3 text-primary" />
                    <span>{kabar.komunitas?.nama || "Komunitas"}</span>
                  </>
                )}
              </span>

              {commentsDisabled && (
                <>
                  <span>•</span>
                  <span className="inline-flex items-center gap-1 text-secondary font-semibold">
                    <MessageSquareOff className="h-3 w-3" />
                    <span>Komentar Tutup</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Action buttons for author / admin */}
        {canManagePost && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setConfirmAction({
                  type: "toggle_comments",
                  newDisabled: !commentsDisabled,
                })
              }
              disabled={isPendingToggleComments}
              className={cn(
                "flex min-h-[34px] h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors border cursor-pointer",
                commentsDisabled
                  ? "bg-secondary/10 text-secondary border-secondary/30 hover:bg-secondary/20"
                  : "text-muted-foreground border-border hover:bg-muted"
              )}
              title={
                commentsDisabled
                  ? "Komentar sedang dinonaktifkan. Klik untuk mengaktifkan kembali."
                  : "Klik untuk menonaktifkan komentar pada postingan ini."
              }
            >
              {isPendingToggleComments ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : commentsDisabled ? (
                <>
                  <MessageSquareOff className="h-3.5 w-3.5 text-secondary" />
                  <span className="hidden sm:inline">Buka Komentar</span>
                </>
              ) : (
                <>
                  <MessageCircle className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="hidden sm:inline">Tutup Komentar</span>
                </>
              )}
            </button>

            {canDelete && (
              <button
                onClick={() => setConfirmAction({ type: "delete_post" })}
                disabled={isPendingDelete}
                aria-label="Hapus postingan"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-rose-50 hover:text-rose-600 transition-colors border border-transparent hover:border-rose-200 cursor-pointer"
                title="Hapus postingan kabar"
              >
                {isPendingDelete ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-600" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Post Text Content */}
      <div className="px-4 py-2 text-sm sm:text-base leading-relaxed text-foreground whitespace-pre-line break-words">
        {kabar.konten}
      </div>

      {/* Reaction Summary Pills */}
      {totalReactions > 0 && (
        <div className="flex items-center gap-2 px-4 pt-1 text-xs font-semibold text-muted-foreground">
          <div className="flex -space-x-1 overflow-hidden">
            {Object.keys(reactionCounts)
              .filter((k) => reactionCounts[k] > 0)
              .map((emoji) => (
                <span
                  key={emoji}
                  className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-xs border border-card shadow-2xs"
                >
                  {emoji}
                </span>
              ))}
          </div>
          <span>{totalReactions} Reaksi</span>
        </div>
      )}

      {/* Interactive Bottom Bar */}
      <div className="relative mt-2 border-t border-border px-4 py-2 flex items-center justify-between">
        <div className="relative">
          <button
            onClick={handleReactionButtonClick}
            disabled={isPendingReaction}
            className={cn(
              "flex min-h-[38px] h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all border cursor-pointer",
              userReaction
                ? "bg-primary/10 text-primary border-primary/30 shadow-2xs font-bold"
                : "border-border text-foreground hover:bg-muted"
            )}
          >
            <span className="text-sm">{userReaction || "😊"}</span>
            <span>{userReaction ? "Bereaksi" : "Beri Reaksi"}</span>
          </button>

          {showReactionPicker && (
            <div className="absolute bottom-full left-0 mb-2 flex items-center gap-1.5 rounded-lg border border-border bg-card p-1.5 shadow-lg animate-in fade-in zoom-in-95 z-20">
              {AVAILABLE_REACTIONS.map((item) => (
                <button
                  key={item.emoji}
                  onClick={() => handleReactionClick(item.emoji)}
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-md text-base transition-transform hover:scale-125 active:scale-95 cursor-pointer",
                    userReaction === item.emoji &&
                      "bg-primary/15 scale-110 border border-primary/30"
                  )}
                  title={item.label}
                >
                  {item.emoji}
                </button>
              ))}
            </div>
          )}
        </div>

        <button
          onClick={() => setShowComments(!showComments)}
          className={cn(
            "flex min-h-[38px] h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all border cursor-pointer",
            showComments
              ? "bg-primary text-primary-foreground border-primary shadow-2xs font-bold"
              : "border-border text-foreground hover:bg-muted"
          )}
        >
          {commentsDisabled ? (
            <MessageSquareOff className="h-3.5 w-3.5 text-secondary" />
          ) : (
            <MessageCircle className="h-3.5 w-3.5" />
          )}
          <span>{comments.length} Komentar</span>
        </button>
      </div>

      {/* Expanded Comments Section */}
      {showComments && (
        <KabarCommentsSection
          kabarOwnerId={kabar.user_id}
          currentUserId={currentUserId}
          isSuperAdmin={isSuperAdmin}
          comments={comments}
          commentsDisabled={commentsDisabled}
          commentText={commentText}
          onChangeCommentText={setCommentText}
          commentError={commentError}
          onClearCommentError={() => setCommentError(null)}
          replyingTo={replyingTo}
          onClearReplyingTo={() => setReplyingTo(null)}
          onReplyClick={handleReplyClick}
          onDeleteComment={(commentId) =>
            setConfirmAction({ type: "delete_comment", commentId })
          }
          onSubmitComment={handleCommentSubmit}
          onRequireAuth={() => setShowAuthModal(true)}
          isPendingComment={isPendingComment}
          isPendingDeleteComment={isPendingDeleteComment}
          commentInputRef={commentInputRef}
        />
      )}

      {/* Login Prompt Modal for Guests */}
      <LoginPromptModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        title="Silakan Masuk ke Akun"
        description="Silahkan login untuk memberikan reaksi dan komentar pada Kabar Warga."
      />

      {/* Confirm Dialog untuk Postingan & Komentar */}
      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        title={
          confirmAction?.type === "delete_post"
            ? "Hapus Postingan Kabar?"
            : confirmAction?.type === "delete_comment"
            ? "Hapus Komentar?"
            : confirmAction?.newDisabled
            ? "Nonaktifkan Komentar?"
            : "Aktifkan Komentar?"
        }
        description={
          confirmAction?.type === "delete_post"
            ? "Apakah Anda yakin ingin menghapus postingan kabar ini? Tindakan ini bersifat permanen."
            : confirmAction?.type === "delete_comment"
            ? "Apakah Anda yakin ingin menghapus komentar ini?"
            : confirmAction?.newDisabled
            ? "Apakah Anda yakin ingin menonaktifkan komentar pada postingan ini? Pengguna lain tidak akan dapat mengirim komentar."
            : "Apakah Anda ingin mengaktifkan kembali komentar pada postingan ini?"
        }
        confirmLabel={
          confirmAction?.type === "delete_post"
            ? "Ya, Hapus Kabar"
            : confirmAction?.type === "delete_comment"
            ? "Ya, Hapus Komentar"
            : confirmAction?.newDisabled
            ? "Ya, Nonaktifkan"
            : "Ya, Aktifkan"
        }
        variant={
          confirmAction?.type === "delete_post" ||
          confirmAction?.type === "delete_comment"
            ? "destructive"
            : "warning"
        }
        isLoading={
          isPendingDelete || isPendingDeleteComment || isPendingToggleComments
        }
        onConfirm={executeConfirmedAction}
      />
    </article>
  );
}
