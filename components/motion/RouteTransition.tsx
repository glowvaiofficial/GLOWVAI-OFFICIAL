"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";

/**
 * The page change: the new page fades in and a short scan line runs across the top.
 * It animates the existing #main element, so nothing is remounted and the first load is never delayed.
 * The shop, vendor and rider screens have their own movement and are left alone.
 */
export function RouteTransition() {
  const pathname = usePathname();
  const previous = useRef(pathname);
  const [run, setRun] = useState(0);

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setRun((n) => n + 1);
    // opacity only: a transform here would move fixed bars inside the page.
    document.getElementById("main")?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
  }, [pathname]);

  return run ? <span key={run} aria-hidden="true" className="gv-routebar" /> : null;
}
