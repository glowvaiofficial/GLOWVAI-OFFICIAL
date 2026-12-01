"use client";

import { runIdle } from "@/lib/idle";
import { isLite, markLite, onLite, watchFrames } from "@/lib/gl-governor";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { NOVA_COLORS, NOVA_CTA, NOVA_HEAD, NOVA_NOTE, NOVA_STAGES } from "@/config/nova";
import type { NovaEngine } from "./engine";
import "./nova.css";

const ss = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/**
 * The words and the ring graphic are plain HTML, so the section reads fine with no WebGL. With motion allowed the section
 * becomes tall with a sticky stage; the particle engine (three.js) is fetched only when the section is near the screen
 * and only where WebGL works. Reduced motion: a still, short version with every stage's text.
 */
export function NovaSection() {
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tall, setTall] = useState(false);
  const [near, setNear] = useState(false);
  const [live, setLive] = useState(false);
  const [lite, setLite] = useState(false); // this device cannot keep up: the scene stays off and the CSS ring shows
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setTall(!mq.matches && !isLite());
    apply();
    setLite(isLite());
    mq.addEventListener("change", apply);
    const off = onLite(() => setLite(true));
    return () => { mq.removeEventListener("change", apply); off(); };
  }, []);

  // while the scene is on screen, check the page really draws smoothly; if not, every 3D section goes plain
  useEffect(() => {
    const el = rootRef.current;
    if (!live || !el) return;
    return watchFrames(el, markLite);
  }, [live]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el || !tall) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    // near: build the scene; far: release its WebGL context (the page height does not change, so nothing jumps)
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setNear(true); }, { rootMargin: "800px 0px" });
    const far = new IntersectionObserver(([e]) => { if (!e?.isIntersecting) setNear(false); }, { rootMargin: "1500px 0px" });
    io.observe(el);
    far.observe(el);
    return () => { io.disconnect(); far.disconnect(); };
  }, [tall]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !tall) return;
    let engine: NovaEngine | null = null;
    let cancelled = false;
    let raf = 0;
    let visible = false;
    let last = -1;
    let cancelIdle: () => void = () => {};

    const measure = () => {
      raf = 0;
      const r = root.getBoundingClientRect();
      const span = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / span));
      const P = Math.min(4, Math.max(0, p * 4.4 - 0.2));
      const i = Math.min(3, Math.floor(P));
      const m = i + ss((P - i - 0.3) / 0.4);
      const st = Math.min(4, Math.round(m));
      if (st !== last) { last = st; setStage(st); }
      engine?.setProgress(m);
    };
    const queue = () => { if (!raf) raf = requestAnimationFrame(measure); };
    const sync = () => engine?.setActive(visible && !document.hidden);
    const onResize = () => { engine?.resize(); queue(); };

    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; sync(); queue(); }, { rootMargin: "100px 0px" });
    io.observe(root);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", sync);
    measure();

    if (near && !lite) {
      // WebGL check first, so the three.js bundle is never downloaded where it cannot run
      let ok = false;
      try {
        const t = document.createElement("canvas");
        ok = !!(t.getContext("webgl2") || t.getContext("webgl"));
      } catch { ok = false; }
      if (ok) {
        const phone = window.innerWidth < 768;
        const weak = (navigator.hardwareConcurrency || 8) <= 4;
        // build the scene between frames, not in the middle of a scroll
        cancelIdle = runIdle(() => { import("./engine").then(({ createNova }) => {
          if (cancelled || !canvasRef.current) return;
          try {
            engine = createNova({
              canvas: canvasRef.current,
              count: phone ? 20000 : weak ? 40000 : 65000,
              maxDpr: phone ? 1 : 1.25,
              phone,
              colors: { brand: NOVA_COLORS.brand, pale: NOVA_COLORS.pale },
              reduced: false,
            });
            setLive(true);
            sync();
            measure();
          } catch { engine = null; }
        }).catch(() => { /* stays on the CSS ring */ }); });
      }
    }

    return () => {
      cancelled = true;
      cancelIdle();
      if (raf) cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", sync);
      engine?.destroy();
      setLive(false);
    };
  }, [tall, near, lite]);

  const cls = ["gv-nova", tall ? "gv-nova-tall" : "gv-nova-static", live ? "gv-nova-live" : ""].join(" ");
  const last = stage === NOVA_STAGES.length - 1;

  return (
    <section ref={rootRef} className={cls} aria-labelledby={NOVA_HEAD.id}>
      <div className="gv-nova-stage">
        <div className="gv-nova-glow" aria-hidden="true" />
        <div className="gv-nova-ring" aria-hidden="true"><i /><i /><i /></div>
        {tall && <canvas ref={canvasRef} className="gv-nova-canvas" aria-hidden="true" />}
        <div className="gv-nova-copy">
          <div>
            <p className="gv-nova-eyebrow">The scan, in light</p>
            <h2 id={NOVA_HEAD.id} className="gv-nova-title">{NOVA_HEAD.title}</h2>
          </div>
          <div>
            <ol className="gv-nova-steps">
              {NOVA_STAGES.map((s, i) => (
                <li key={s.title} className="gv-nova-step" data-on={!tall || stage === i}>
                  <p className="gv-nova-eyebrow">{`0${i + 1} · ${s.label}`}</p>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </li>
              ))}
            </ol>
            {tall && (
              <div className="gv-nova-dots" aria-hidden="true">
                {NOVA_STAGES.map((s, i) => <span key={s.title} data-on={stage === i} />)}
              </div>
            )}
            <div className="gv-nova-foot">
              <Link href={NOVA_CTA.href} className="gv-nova-cta" data-strong={last} data-track="scan_cta_click">{NOVA_CTA.label}</Link>
              <p className="gv-nova-note">{NOVA_NOTE}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
