"use client";

import { useEffect } from "react";
import { dismissToast, showToast, useToasts } from "@/lib/vendor-web/toast";

/**
 * Compatibility wrapper: render <Toast message=...> while a screen has something to say and it is handed to the shared
 * stack (max 3, 5 s each, announced politely). The parent's own state is cleared at once through onDismiss.
 */
export function Toast({ message, tone = "success", onDismiss }: { message: string; tone?: "success" | "error"; onDismiss: () => void; durationMs?: number }) {
  useEffect(() => {
    showToast(message, tone);
    onDismiss();
    // Only a new message should raise a toast.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [message, tone]);
  return null;
}

/** The visible stack. Mounted once, in the shell. The live region always exists so screen readers pick up new items. */
export function ToastHost() {
  const toasts = useToasts();
  return (
    <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md flex-col items-stretch gap-2 lg:bottom-6">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === "error" ? "alert" : "status"}
          className={`vw-fade-in pointer-events-auto flex items-center justify-between gap-3 rounded-[12px] py-1.5 pl-4 pr-1.5 text-[14px] font-semibold text-white shadow-[0_18px_36px_-14px_rgba(11,27,63,0.6)] ${t.tone === "error" ? "bg-[#B42318]" : "bg-[#0F172A]"}`}
        >
          <span className="min-w-0 py-2">{t.message}</span>
          <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss message" className="min-h-[44px] shrink-0 rounded-[10px] px-3 text-white/90 underline underline-offset-2">
            Close
          </button>
        </div>
      ))}
    </div>
  );
}
