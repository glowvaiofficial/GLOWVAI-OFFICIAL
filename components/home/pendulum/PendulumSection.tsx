"use client";

import React, { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { PENDULUM, PENDULUM_FOOT } from "@/config/pendulum";
import { isLite } from "@/lib/gl-governor";
import { getAssetPath } from "@/lib/utils";

// The 3D swing (three.js) is fetched only when the section is about to scroll into view, and only where WebGL works, so it never
// slows the first screen. Until then the section shows the same words as plain links: search engines and people on slow
// connections still get every question and the answer.
const PendulumHero = dynamic(() => import("./PendulumHero").then((m) => m.PendulumHero), { ssr: false });

export function PendulumSection() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (isLite()) return; // a device that could not keep up before keeps the plain version
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    // Wait until the page has finished loading and the browser is idle, so the 3D code never competes with the first screen
    // (the swing sits just under the hero, so it would otherwise start on the first paint).
    let io: IntersectionObserver | undefined;
    let cancelled = false;
    let idleId = 0;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (n: number) => void };
    const arm = () => {
      if (cancelled) return;
      io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setNear(true); io?.disconnect(); } }, { rootMargin: "300px 0px" });
      io.observe(el);
    };
    // Start on the first touch, scroll or key press, or after a few seconds for a visitor who is just looking.
    const events = ["pointerdown", "touchstart", "scroll", "keydown", "wheel"] as const;
    let timer = 0;
    const go = () => {
      events.forEach((ev) => window.removeEventListener(ev, go));
      window.clearTimeout(timer);
      const run = () => arm();
      if (typeof w.requestIdleCallback === "function") idleId = w.requestIdleCallback(run, { timeout: 1500 });
      else idleId = window.setTimeout(run, 200);
    };
    events.forEach((ev) => window.addEventListener(ev, go, { passive: true, once: true }));
    timer = window.setTimeout(go, 9000);
    const afterLoad = go;
    return () => {
      cancelled = true;
      events.forEach((ev) => window.removeEventListener(ev, afterLoad));
      window.clearTimeout(timer);
      if (idleId) { if (w.cancelIdleCallback) w.cancelIdleCallback(idleId); else window.clearTimeout(idleId); }
      io?.disconnect();
    };
  }, []);

  const options = { ...PENDULUM, logo: PENDULUM.logo ? getAssetPath(PENDULUM.logo) : "" };

  return (
    <div ref={ref}>
      {near ? (
        <PendulumHero {...options} font="var(--font-display)" tracking="-0.03em" className="gv-pd">
          <span className="gv-pd-tag">{PENDULUM_FOOT.line}</span>
          <Link className="gv-pd-link" href={PENDULUM_FOOT.link.href}>{PENDULUM_FOOT.link.label}</Link>
        </PendulumHero>
      ) : (
        <section aria-labelledby="skin-questions" className="relative flex items-center justify-center text-center px-6 py-24" style={{ background: PENDULUM.colors.bg2, minHeight: "min(100svh, 820px)" }}>
          <div>
            <h2 id="skin-questions" className="font-display font-semibold text-[clamp(2.25rem,1rem+5vw,4.5rem)] leading-[1] tracking-[-0.03em]" style={{ color: PENDULUM.colors.ink }}>
              {PENDULUM.answer}
            </h2>
            <ul className="mt-8 flex flex-wrap justify-center gap-3">
              {PENDULUM.questions.map((q) => {
                const item = typeof q === "string" ? { text: q, link: "" } : { text: q.text, link: q.link ?? "" };
                return (
                  <li key={item.text}>
                    <Link href={item.link || "/face-analysis"} className="inline-flex min-h-11 items-center rounded-full border border-[#0B2F9E]/30 px-5 font-semibold" style={{ color: PENDULUM.colors.ink }}>
                      {item.text}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}
    </div>
  );
}
