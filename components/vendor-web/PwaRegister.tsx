"use client";

import { useEffect, useState } from "react";

// Registers the shell-only service worker (scope /vendor/) and shows a slow or lost network notice.
export function PwaRegister() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/vendor/sw.js", { scope: "/vendor/" }).catch(() => undefined);
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  if (online) return null;
  return (
    <div role="status" className="sticky top-0 z-50 bg-[#B42318] px-4 py-2 text-center text-[14px] font-semibold text-white">
      You are offline. Orders and stock will not update until your connection is back.
    </div>
  );
}
