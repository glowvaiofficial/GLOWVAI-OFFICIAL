"use client";

import React, { useEffect, useRef, useState } from "react";
import { runIdle } from "@/lib/idle";
import { isLite, markLite, onLite, watchFrames } from "@/lib/gl-governor";
import { AETHER_COPY, AETHER_STAGE_STARTS, AETHER_STEPS } from "@/config/aether";
import "./aether.css";

const stageAt = (p: number) => {
  let s = 0;
  AETHER_STAGE_STARTS.forEach((v, i) => { if (p >= v) s = i; });
  return s;
};

function webglWorks() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * The markup that renders first is the static version (four steps and an SVG route line). The WebGL fly-through is
 * fetched only when the section is near the screen, WebGL works and motion is allowed. Then the section becomes a tall
 * track with a sticky canvas, and the same four steps fade in as you scroll.
 */
export function Aether() {
  const rootRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [lite, setLite] = useState(false);
  const [on, setOn] = useState(false); // the engine (and its WebGL context) exists only while the reader is near
  const [can, setCan] = useState(false);
  const [live, setLive] = useState(false);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setNear(true); setOn(true); } }, { rootMargin: "900px 0px" });
    const far = new IntersectionObserver(([e]) => { if (!e?.isIntersecting) setOn(false); }, { rootMargin: "1600px 0px" });
    io.observe(el);
    far.observe(el);
    return () => { io.disconnect(); far.disconnect(); };
  }, []);

  useEffect(() => {
    if (!near) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setCan(!reduced && !isLite() && webglWorks());
  }, [near]);

  // once the engine module has loaded, switch to the tall track
  const [mod, setMod] = useState<typeof import("./engine") | null>(null);
  useEffect(() => {
    if (!can) return;
    let cancelled = false;
    import("./engine").then((m) => { if (!cancelled) { setMod(m); setLive(true); } }).catch(() => setLive(false));
    return () => { cancelled = true; };
  }, [can]);

  // start the engine after the track and its canvas mount exist
  useEffect(() => {
    if (!live || !mod || !on || lite) return;
    const mount = mountRef.current;
    const track = trackRef.current;
    if (!mount || !track) return;
    const phone = window.matchMedia("(max-width: 700px)").matches;
    let eng: ReturnType<typeof mod.createAether> | null = null;
    let cleanup = () => {};
    // build the scene between frames, not in the middle of a scroll
    const cancelIdle = runIdle(() => {
      eng = mod.createAether({ mount, phone, onLost: () => { setLive(false); setMod(null); } });
      if (!eng) { setLive(false); setMod(null); return; }
      cleanup = wire(eng, track);
    });
    return () => { cancelIdle(); cleanup(); eng?.destroy(); eng = null; };

    function wire(eng: { resize(): void; setProgress(p: number): void; setActive(a: boolean): void }, track: HTMLDivElement) {
    const io = new IntersectionObserver(([e]) => eng.setActive(!!e?.isIntersecting), { rootMargin: "100px 0px" });
    io.observe(track);
    let ticking = false;
    const update = () => {
      ticking = false;
      const r = track.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      eng.setProgress(p);
      const s = stageAt(p);
      setStage((prev) => (prev === s ? prev : s));
    };
    const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
    const onResize = () => { eng.resize(); update(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    update();
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
    }
  }, [live, mod, on, lite]);

  // slow device: release the scene, keep the tall layout and its text
  useEffect(() => onLite(() => setLite(true)), []);
  useEffect(() => {
    const el = trackRef.current;
    if (!live || !on || lite || !el) return;
    return watchFrames(el, markLite);
  }, [live, on, lite]);

  const head = (
    <div className="gv-ae-head">
      <p className="gv-ae-eyebrow">{AETHER_COPY.eyebrow}</p>
      <h2 id="aether-title" className="gv-ae-title">{AETHER_COPY.title}</h2>
      <p className="gv-ae-lede">{AETHER_COPY.lede}</p>
    </div>
  );

  return (
    <section ref={rootRef} aria-labelledby="aether-title" className={`gv-ae${live ? " gv-ae-live" : ""}`} data-stage={stage}>
      {live ? (
        <div ref={trackRef} className="gv-ae-track">
          <div className="gv-ae-sticky">
            <div ref={mountRef} className="gv-ae-gl" aria-hidden="true" />
            <div className="gv-ae-shade" aria-hidden="true" />
            <div className="gv-page gv-ae-overlay">
              {head}
              <div className="gv-ae-bottom">
                <ol className="gv-ae-cards" aria-label={AETHER_COPY.stepsLabel}>
                  {AETHER_STEPS.map((s, i) => (
                    <li key={s.n} className={`gv-ae-card${i === stage ? " is-on" : ""}`} aria-current={i === stage ? "step" : undefined}>
                      <span className="gv-ae-n">{s.n}</span>
                      <h3 className="gv-ae-stepTitle">{s.title}</h3>
                      <p className="gv-ae-stepBody">{s.body}</p>
                    </li>
                  ))}
                </ol>
                <div className="gv-ae-rail" aria-hidden="true">
                  {AETHER_STEPS.map((s, i) => (
                    <span key={s.n} className={`gv-ae-tick${i <= stage ? " is-on" : ""}`} />
                  ))}
                </div>
                <p className="gv-ae-note">{AETHER_COPY.note}</p>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="gv-page gv-ae-static">
          {head}
          <div className="gv-ae-route">
            <svg className="gv-ae-line" viewBox="0 0 24 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
              <path d="M12 0 C 15 20, 9 35, 12 50 S 15 80, 12 100" fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
            </svg>
            <ol className="gv-ae-steps" aria-label={AETHER_COPY.stepsLabel}>
              {AETHER_STEPS.map((s) => (
                <li key={s.n} className="gv-ae-step">
                  <span className="gv-ae-dot" aria-hidden="true" />
                  <span className="gv-ae-n">{s.n}</span>
                  <h3 className="gv-ae-stepTitle">{s.title}</h3>
                  <p className="gv-ae-stepBody">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
          <p className="gv-ae-note">{AETHER_COPY.note}</p>
        </div>
      )}
    </section>
  );
}
