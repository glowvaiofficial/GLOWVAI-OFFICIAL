"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, ScanFace } from "lucide-react";
import { isLite, markLite, onLite, watchFrames } from "@/lib/gl-governor";
import { runIdle } from "@/lib/idle";
import { MEDICAL_NOTE } from "@/config/privacy-copy";
import { deliverySteps, howSteps, routineProducts, scanMarkers, scanTips } from "@/config/home-content";
import { Poster } from "./Poster";
import type { ScanEngine } from "./engine";
import "./story.css";

/**
 * The top of the home page: one idea carried through five chapters. A cloud of points is your face inside the Glow Ring, the ring
 * scans it, marks the four things the report reads, the points become a four step routine, then the way to your door.
 *
 * All words are plain HTML. The 3D (ogl, ./engine) is fetched only after the page has loaded and is idle. Before that, and
 * whenever motion is reduced, WebGL is missing or the device is too slow, each chapter shows its still drawing instead. A visitor
 * who has already scrolled keeps the layout, so the page does not jump: the stage shows the still drawing of the chapter in view.
 */
const CHAPTERS = 5;
const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

const cta =
  "gv-scanring inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-full bg-brand px-8 text-[1.0625rem] font-medium text-white transition-colors duration-200 hover:bg-brand-dark focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-brand";
const quiet =
  "inline-flex min-h-11 items-center gap-2 rounded font-medium text-ink underline decoration-ink/30 underline-offset-[5px] hover:text-brand hover:decoration-brand focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand";

function Chapter({ i, id, labelledBy, children }: { i: number; id?: string; labelledBy: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className="gv-story-step" data-step={i}>
      <Poster stage={i} className="gv-story-still" />
      <div className="gv-page gv-story-row">
        <div className="gv-story-text">{children}</div>
      </div>
    </section>
  );
}

const Title = ({ id, children }: { id: string; children: React.ReactNode }) => (
  <h2 id={id} className="text-[clamp(1.75rem,1.1rem+2.6vw,3.25rem)] font-bold leading-[1.06] tracking-[-0.03em] text-ink">
    {children}
  </h2>
);
const Lede = ({ children }: { children: React.ReactNode }) => (
  <p className="mt-3 max-w-[46ch] text-[clamp(1rem,0.95rem+0.3vw,1.1875rem)] leading-[1.55] text-ink-muted">{children}</p>
);

export function ScanStory({ city = "Vijayawada" }: { city?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<"wait" | "live" | "static">("wait");
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const root = rootRef.current;
    const mount = mountRef.current;
    if (!root || !mount) return;
    const lite = isLite();
    if (reduce.matches || (lite && window.scrollY <= 8)) {
      setMode("static");
      return;
    }

    let dead = false;
    let off = lite; // no 3D from here on
    let engine: ScanEngine | null = null;
    let stopWatch = () => {};
    let cancelIdle = () => {};
    let raf = 0;
    let visible = true;

    const measure = () => {
      raf = 0;
      const steps = root.querySelectorAll<HTMLElement>(".gv-story-step");
      const mid = window.innerHeight * 0.55;
      const centres = Array.from(steps, (s) => {
        const r = s.getBoundingClientRect();
        return r.top + Math.min(r.height, window.innerHeight) / 2;
      });
      let v = 0;
      for (let i = 0; i < centres.length - 1; i++) {
        if (mid >= centres[i]) v = i + smooth(((mid - centres[i]) / Math.max(1, centres[i + 1] - centres[i]) - 0.2) / 0.6);
      }
      engine?.setStage(v);
      setStage(Math.round(v));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    const onResize = () => {
      engine?.resize();
      onScroll();
    };
    const fail = () => {
      off = true;
      engine?.destroy();
      engine = null;
      stopWatch();
      if (!dead) setMode(window.scrollY > 8 ? "wait" : "static");
    };

    const start = async () => {
      if (off) return;
      try {
        const { createScanEngine } = await import("./engine");
        if (dead || off) return;
        engine = createScanEngine(mount, { onLost: fail });
        if (!engine) return fail();
        engine.setActive(visible);
        setMode("live");
        measure();
        stopWatch = watchFrames(root, markLite);
      } catch {
        fail();
      }
    };

    // After the page has loaded and the browser is idle, so the words and buttons never wait for 3D.
    let timer = 0;
    const arm = () => {
      timer = window.setTimeout(() => {
        cancelIdle = runIdle(() => void start());
      }, 350);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });

    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      engine?.setActive(visible);
    });
    io.observe(root);
    const offLite = onLite(fail);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    onScroll(); // a reload can restore the scroll position part way down

    return () => {
      dead = true;
      window.removeEventListener("load", arm);
      window.clearTimeout(timer);
      cancelIdle();
      stopWatch();
      offLite();
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      engine?.destroy();
    };
  }, []);

  return (
    <div ref={rootRef} id="scan-story" className="gv-story" data-mode={mode} data-stage={stage}>
      <div className="gv-story-stage" aria-hidden="true">
        <div className="gv-story-glow" />
        <Poster stage={stage} className="gv-story-poster" />
        <div ref={mountRef} className="gv-story-gl" />
        <ol className="gv-story-rail">
          {Array.from({ length: CHAPTERS }, (_, i) => (
            <li key={i} data-on={stage === i ? "1" : undefined} />
          ))}
        </ol>
      </div>

      <div className="gv-story-steps">
        <Chapter i={0} labelledBy="hero-title">
          <h1 id="hero-title" className="text-[clamp(2.625rem,1.4rem+4.6vw,5.25rem)] font-bold leading-[0.98] tracking-[-0.04em] text-ink">
            Skincare
            <br /> starts <span className="text-brand">here.</span>
          </h1>
          <p className="mt-4 max-w-[40ch] text-[clamp(1.0625rem,1rem+0.4vw,1.3125rem)] leading-[1.5] text-ink-muted">
            A free skin scan in the GlowVai app, and a simple routine from our shop at your door in about 15 minutes in {city}.
          </p>
          <div className="mt-6 flex flex-col gap-x-7 gap-y-2 sm:flex-row sm:items-center">
            <Link href="/face-analysis" data-track="scan_cta_click" data-track-location="hero" className={cta}>
              <ScanFace className="h-5 w-5" aria-hidden="true" />
              Skin scan in our app
            </Link>
            <Link href="/shop" data-track="shop_cta_click" data-track-location="hero" className={`${quiet} self-center`}>
              or browse the shop
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <p className="mt-4 text-[14px] text-ink-light">A cosmetic skin check, not a medical diagnosis.</p>
        </Chapter>

        <Chapter i={1} id="how-it-works" labelledBy="how-title">
          <Title id="how-title">A selfie in the app, then your result.</Title>
          <Lede>The GlowVai app looks for visible signs on your skin. Every result is an estimate.</Lede>
          <ol className="gv-story-list mt-5">
            {howSteps.map((s) => (
              <li key={s.title} className="flex gap-4 border-t border-ink/10 py-3">
                <span className="w-14 shrink-0 text-[15px] font-bold tabular-nums text-brand">{s.stamp}</span>
                <span>
                  <span className="block font-bold text-ink">{s.title}</span>
                  <span className="block text-[15px] leading-snug text-ink-muted">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[14px] text-ink-light">{scanTips.map((t) => t.label).join(" · ")}</p>
          <div className="mt-4">
            <Link href="/face-analysis" data-track="scan_cta_click" data-track-location="how_it_works" className={cta}>
              About the app scan
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Link>
          </div>
        </Chapter>

        <Chapter i={2} id="what-we-check" labelledBy="checks-title">
          <Title id="checks-title">What the app looks for.</Title>
          <Lede>A visual check of one photo from your phone.</Lede>
          <ul className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
            {scanMarkers.map((m) => (
              <li key={m.title} className="border-t-2 border-brand pt-2">
                <h3 className="text-lg font-bold text-ink">{m.title}</h3>
                <p className="mt-0.5 text-[14px] leading-snug text-ink-muted">{m.body}</p>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[13px] text-ink-light">A cosmetic skin check, not a medical diagnosis.</p>
          <Link href="/face-analysis" data-track="scan_cta_click" data-track-location="markers_link" className={`${quiet} mt-2`}>
            How the app scan works
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Chapter>

        <Chapter i={3} labelledBy="routine-title">
          <Title id="routine-title">Then a simple routine.</Title>
          <Lede>Cleanse, treat, moisturise, protect. Four steps is plenty.</Lede>
          <ol className="mt-5">
            {routineProducts.map((p, i) => (
              <li key={p.slug} className="flex items-baseline gap-4 border-t border-ink/10 py-2.5">
                <span className="w-24 shrink-0 text-[14px] font-bold text-brand">
                  {i + 1}. {p.step}
                </span>
                <Link
                  href={`/product/${p.slug}`}
                  className="-my-2.5 inline-flex min-h-11 items-center text-[15px] leading-snug text-ink hover:text-brand focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-brand"
                >
                  {p.name}
                </Link>
              </li>
            ))}
          </ol>
          <a href="#products" className={`${quiet} mt-3`}>
            See the routine and prices
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </Chapter>

        <Chapter i={4} labelledBy="way-title">
          <Title id="way-title">From a store near you to your door.</Title>
          <Lede>Orders are packed at partner stores in Vijayawada and sent by rider. Delivery time depends on distance, traffic and stock.</Lede>
          <ol className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4">
            {deliverySteps.map((s, i) => (
              <li key={s.title} className="border-t-2 border-brand pt-2">
                <h3 className="font-bold text-ink">
                  {i + 1}. {s.title}
                </h3>
                <p className="mt-0.5 text-[14px] leading-snug text-ink-muted">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-x-6">
            <a href="#delivery" className={quiet}>
              Check your pincode
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <Link href="/delivery" className={quiet}>
              Delivery details
            </Link>
          </div>
          <p className="mt-1 text-[13px] text-ink-light">An illustration, not a live map.</p>
        </Chapter>
      </div>
    </div>
  );
}
