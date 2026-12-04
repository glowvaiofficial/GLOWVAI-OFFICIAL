"use client";

import { useEffect } from "react";

/**
 * Sets the browser-tab title and keeps it: the framework writes its own default title after a page opens, so a
 * MutationObserver puts ours back if that happens. Cleans up when the screen goes away.
 */
export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    const target = document.head;
    const observer = new MutationObserver(apply);
    observer.observe(target, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [title]);
}
