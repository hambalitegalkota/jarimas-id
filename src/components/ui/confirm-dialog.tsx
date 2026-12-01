"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { AlertTriangle, HelpCircle, Loader2, ShieldAlert, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "default" | "destructive" | "warning";
  isLoading?: boolean;
  onConfirm: () => void | Promise<void>;
}

/**
 * Dialog konfirmasi non-blocking standar untuk menggantikan window.confirm bawaan browser.
 * Dirancang ramah mobile (min-h-[44px]), mendukung loading state, dan berada di layer atas modal lain (z-[75]).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  variant = "default",
  isLoading = false,
  onConfirm,
}: ConfirmDialogProps) {
  const handleConfirmClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await onConfirm();
  };

  const handleCancelClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isLoading) {
      onOpenChange(false);
    }
  };

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isLoading) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop
          onClick={(e) => e.stopPropagation()}
          className="fixed inset-0 z-[74] bg-black/50 backdrop-blur-xs duration-150 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0"
        />
        <DialogPrimitive.Popup
          onClick={(e) => e.stopPropagation()}
          className="fixed top-1/2 left-1/2 z-[75] grid w-full max-w-[calc(100%-2rem)] sm:max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl border border-border bg-card p-5 text-sm text-card-foreground shadow-2xl duration-150 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          {!isLoading && (
            <DialogPrimitive.Close
              onClick={(e) => e.stopPropagation()}
              render={
                <Button
                  variant="ghost"
                  className="absolute top-2.5 right-2.5 cursor-pointer"
                  size="icon-sm"
                />
              }
            >
              <XIcon className="h-4 w-4" />
              <span className="sr-only">Tutup</span>
            </DialogPrimitive.Close>
          )}

          <div className="flex items-start gap-3.5 pr-6">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border",
                variant === "destructive"
                  ? "bg-rose-500/10 border-rose-500/25 text-rose-600 dark:text-rose-400"
                  : variant === "warning"
                  ? "bg-amber-500/10 border-amber-500/25 text-amber-600 dark:text-amber-400"
                  : "bg-primary/10 border-primary/25 text-primary"
              )}
            >
              {variant === "destructive" ? (
                <ShieldAlert className="h-5 w-5" />
              ) : variant === "warning" ? (
                <AlertTriangle className="h-5 w-5" />
              ) : (
                <HelpCircle className="h-5 w-5" />
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <DialogPrimitive.Title className="text-sm sm:text-base font-bold text-foreground leading-snug">
                {title}
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                {description}
              </DialogPrimitive.Description>
            </div>
          </div>

          <div className="-mx-5 -mb-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2 rounded-b-xl border-t border-border bg-muted/40 p-4">
            <Button
              type="button"
              variant="outline"
              disabled={isLoading}
              onClick={handleCancelClick}
              className="min-h-[44px] h-11 w-full sm:w-auto px-4 text-xs font-semibold cursor-pointer"
            >
              {cancelLabel}
            </Button>
            <Button
              type="button"
              variant={variant === "destructive" ? "destructive" : "default"}
              disabled={isLoading}
              onClick={handleConfirmClick}
              className={cn(
                "min-h-[44px] h-11 w-full sm:w-auto px-5 text-xs font-bold cursor-pointer gap-2",
                variant === "warning" &&
                  "bg-amber-600 hover:bg-amber-700 text-white"
              )}
            >
              {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{confirmLabel}</span>
            </Button>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
