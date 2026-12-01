"use client";

import Link from "next/link";
import { RefObject } from "react";
import {
  Send,
  Loader2,
  AlertCircle,
  Reply,
  CornerDownRight,
  X,
  MessageSquareOff,
  Trash2,
} from "lucide-react";
import type { KomentarKabar } from "@/types/database";
import { cn } from "@/lib/utils";

export function formatKabarTimeAgo(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHour = Math.floor(diffMin / 60);
    const diffDay = Math.floor(diffHour / 24);

    if (diffSec < 60) return "Baru saja";
    if (diffMin < 60) return `${diffMin}m lalu`;
    if (diffHour < 24) return `${diffHour}h lalu`;
    if (diffDay < 7) return `${diffDay}d lalu`;
    return date.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
    });
  } catch {
    return "Baru saja";
  }
}

interface KabarCommentsSectionProps {
  kabarOwnerId: string;
  currentUserId?: string | null;
  isSuperAdmin: boolean;
  comments: KomentarKabar[];
  commentsDisabled: boolean;
  commentText: string;
  onChangeCommentText: (val: string) => void;
  commentError: string | null;
  onClearCommentError: () => void;
  replyingTo: { id: string; authorName: string } | null;
  onClearReplyingTo: () => void;
  onReplyClick: (comment: KomentarKabar) => void;
  onDeleteComment: (commentId: string) => void;
  onSubmitComment: (e: React.FormEvent) => void;
  onRequireAuth: () => void;
  isPendingComment: boolean;
  isPendingDeleteComment: boolean;
  commentInputRef: RefObject<HTMLInputElement | null>;
}

export function KabarCommentsSection({
  kabarOwnerId,
  currentUserId,
  isSuperAdmin,
  comments,
  commentsDisabled,
  commentText,
  onChangeCommentText,
  commentError,
  onClearCommentError,
  replyingTo,
  onClearReplyingTo,
  onReplyClick,
  onDeleteComment,
  onSubmitComment,
  onRequireAuth,
  isPendingComment,
  isPendingDeleteComment,
  commentInputRef,
}: KabarCommentsSectionProps) {
  const commentsMap = new Map(comments.map((c) => [c.id, c]));
  const rootComments: KomentarKabar[] = [];
  const repliesByRootId = new Map<string, KomentarKabar[]>();

  comments.forEach((comment) => {
    if (!comment.parent_id || !commentsMap.has(comment.parent_id)) {
      rootComments.push(comment);
    } else {
      let rootId = comment.parent_id;
      while (
        commentsMap.get(rootId)?.parent_id &&
        commentsMap.has(commentsMap.get(rootId)!.parent_id!)
      ) {
        rootId = commentsMap.get(rootId)!.parent_id!;
      }
      const existing = repliesByRootId.get(rootId) || [];
      existing.push(comment);
      repliesByRootId.set(rootId, existing);
    }
  });

  const renderCommentItem = (comment: KomentarKabar, isReply: boolean = false) => {
    const commentAuthor = comment.profiles?.nama_lengkap || "Warga";
    const commentInitial = commentAuthor.charAt(0).toUpperCase();
    const commentProfile = comment.profiles as any;
    const commentAuthorUrl = commentProfile?.username
      ? `/u/${commentProfile.username}`
      : comment.user_id
      ? `/u/${comment.user_id}`
      : null;

    const canDeleteThisComment =
      currentUserId &&
      (comment.user_id === currentUserId ||
        kabarOwnerId === currentUserId ||
        isSuperAdmin);

    let repliedToAuthor: string | null = null;
    if (comment.parent_id && commentsMap.has(comment.parent_id)) {
      repliedToAuthor =
        commentsMap.get(comment.parent_id)?.profiles?.nama_lengkap || "Warga";
    }

    return (
      <div
        key={comment.id}
        className={cn(
          "flex items-start gap-2.5 group/comment",
          isReply && "pt-1"
        )}
      >
        {commentAuthorUrl ? (
          <Link
            href={commentAuthorUrl}
            className={cn(
              "flex shrink-0 items-center justify-center rounded-lg font-bold border hover:ring-2 hover:ring-primary/60 transition-all",
              isReply
                ? "h-7 w-7 text-xs bg-muted border-border text-muted-foreground"
                : "h-8 w-8 text-xs bg-primary/10 border-primary/20 text-primary"
            )}
            title={`Buka profil ${commentAuthor}`}
          >
            {commentInitial}
          </Link>
        ) : (
          <div
            className={cn(
              "flex shrink-0 items-center justify-center rounded-lg font-bold border",
              isReply
                ? "h-7 w-7 text-xs bg-muted border-border text-muted-foreground"
                : "h-8 w-8 text-xs bg-primary/10 border-primary/20 text-primary"
            )}
          >
            {commentInitial}
          </div>
        )}
        <div className="flex-1 rounded-lg border border-border bg-card p-3 text-sm space-y-1 shadow-2xs">
          <div className="flex items-center justify-between gap-1 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {commentAuthorUrl ? (
                <Link
                  href={commentAuthorUrl}
                  className="font-bold text-foreground text-xs sm:text-sm hover:text-primary hover:underline transition-colors"
                  title={`Buka profil ${commentAuthor}`}
                >
                  {commentAuthor}
                </Link>
              ) : (
                <span className="font-bold text-foreground text-xs sm:text-sm">
                  {commentAuthor}
                </span>
              )}

              {repliedToAuthor && (
                <span className="inline-flex items-center gap-1 text-2xs text-primary font-semibold">
                  <span>↳ membalas</span>
                  <span className="underline">@{repliedToAuthor}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span
                className="text-2xs font-medium text-muted-foreground"
                suppressHydrationWarning
              >
                {formatKabarTimeAgo(comment.created_at)}
              </span>

              {!commentsDisabled && (
                <button
                  type="button"
                  onClick={() => onReplyClick(comment)}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer"
                  title={`Balas komentar ${commentAuthor}`}
                >
                  <Reply className="h-3 w-3" />
                  <span>Balas</span>
                </button>
              )}

              {canDeleteThisComment && (
                <button
                  type="button"
                  onClick={() => onDeleteComment(comment.id)}
                  disabled={isPendingDeleteComment}
                  className="inline-flex items-center justify-center h-5 w-5 rounded-md text-muted-foreground hover:bg-rose-50 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
                  title="Hapus komentar ini"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <p className="text-foreground text-xs sm:text-sm leading-relaxed break-words whitespace-pre-line">
            {comment.konten}
          </p>
        </div>
      </div>
    );
  };

  return (
    <div className="border-t border-border bg-muted/40 p-3 sm:p-4 space-y-3">
      {/* List of Threaded Comments */}
      {comments.length === 0 ? (
        <p className="text-center text-xs text-muted-foreground py-2">
          {commentsDisabled ? "Komentar dinonaktifkan." : "Belum ada komentar."}
        </p>
      ) : (
        <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
          {rootComments.map((rootComment) => {
            const replies = repliesByRootId.get(rootComment.id) || [];
            return (
              <div key={rootComment.id} className="space-y-2">
                {renderCommentItem(rootComment, false)}
                {replies.length > 0 && (
                  <div className="ml-3 sm:ml-5 pl-2.5 border-l-2 border-border space-y-2 pt-1">
                    {replies.map((reply) => renderCommentItem(reply, true))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Comment Error Alert */}
      {commentError && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 p-2.5 text-xs font-semibold text-rose-900 animate-in fade-in">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span className="flex-1">{commentError}</span>
          <button
            type="button"
            onClick={onClearCommentError}
            className="text-2xs underline font-bold hover:text-rose-950 cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* New Comment / Reply Input Form */}
      {commentsDisabled ? (
        <div className="flex items-center gap-2 rounded-lg border border-secondary/30 bg-secondary/10 p-3 text-xs font-semibold text-secondary-foreground animate-in fade-in">
          <MessageSquareOff className="h-4 w-4 shrink-0 text-secondary" />
          <span>
            Komentar pada postingan ini telah dinonaktifkan oleh pembuat kabar.
          </span>
        </div>
      ) : (
        <form onSubmit={onSubmitComment} className="space-y-2 pt-1">
          {replyingTo && (
            <div className="flex items-center justify-between rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary border border-primary/20 animate-in fade-in slide-in-from-top-1">
              <div className="flex items-center gap-1.5">
                <CornerDownRight className="h-3.5 w-3.5 shrink-0" />
                <span>
                  Membalas <strong className="font-bold">@{replyingTo.authorName}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={onClearReplyingTo}
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-primary/20 transition-colors cursor-pointer"
                title="Batalkan balasan"
              >
                <X className="h-3 w-3" />
                <span>Batal</span>
              </button>
            </div>
          )}

          <div className="flex items-center gap-2">
            <input
              ref={commentInputRef}
              type="text"
              value={commentText}
              onChange={(e) => {
                onChangeCommentText(e.target.value);
                if (commentError) onClearCommentError();
              }}
              onFocus={() => {
                if (!currentUserId) onRequireAuth();
              }}
              onClick={() => {
                if (!currentUserId) onRequireAuth();
              }}
              readOnly={!currentUserId}
              placeholder={
                currentUserId
                  ? replyingTo
                    ? `Tulis balasan untuk @${replyingTo.authorName}...`
                    : "Tulis komentar Anda..."
                  : "Silahkan login untuk memberikan komentar..."
              }
              className="flex-1 min-h-[44px] h-11 rounded-lg border border-border bg-background px-3.5 text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-hidden"
            />
            <button
              type={currentUserId ? "submit" : "button"}
              onClick={() => {
                if (!currentUserId) onRequireAuth();
              }}
              disabled={currentUserId ? !commentText.trim() || isPendingComment : false}
              className="flex min-h-[44px] h-11 w-11 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary-hover disabled:opacity-50 transition-colors shadow-2xs cursor-pointer shrink-0"
              aria-label={replyingTo ? "Kirim Balasan" : "Kirim Komentar"}
              title={replyingTo ? "Kirim Balasan" : "Kirim Komentar"}
            >
              {isPendingComment ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
