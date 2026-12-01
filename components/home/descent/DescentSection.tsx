"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { DESCENT_CTA, DESCENT_GAUGE, DESCENT_ZONES } from "@/config/descent";
import { runIdle } from "@/lib/idle";
import { isLite, markLite, onLite, watchFrames } from "@/lib/gl-governor";
import type { Descent } from "./engine";
import "./descent.css";

/**
 * "Go deeper than the surface": a scroll-driven descent into the skin.
 *
 * The scene (three.js, in ./engine) is fetched only when this section is about to scroll into view, and only where WebGL works
 * and the visitor has not asked for reduced motion. Everywhere else (and until then) the same four zones show as plain text on
 * CSS depth bands. All words stay in the DOM either way. Scroll progress is progress through THIS section only.
 */
type Mode = "static" | "live";

const N = DESCENT_ZONES.length;
const zoneOf = (p: number) => Math.min(N - 1, Math.floor(p * N));

function webglWorks(): boolean {
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") || c.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function ZoneCopy({ i, active, live }: { i: number; active: boolean; live: boolean }) {
  const z = DESCENT_ZONES[i];
  const Heading = i === 0 ? "h2" : "h3";
  return (
    <div className="gv-ds-copy" data-zone={i} data-active={active ? "true" : "false"}>
      <p className="gv-ds-label">{z.label}</p>
      <Heading id={i === 0 ? "descent-title" : undefined} className="gv-ds-title">
        {z.title}
      </Heading>
      <p className="gv-ds-body">{z.body}</p>
      <ul className="gv-ds-chips">
        {z.chips.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      {i === N - 1 ? (
        <Link href={DESCENT_CTA.href} className="gv-ds-cta" tabIndex={live && !active ? -1 : undefined}>
          {DESCENT_CTA.label}
        </Link>
      ) : null}
    </div>
  );
}

export function DescentSection() {
  const [mode, setMode] = useState<Mode>("static");
  const [active, setActive] = useState(0);
  const trackRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);

  // decide once, on the client: the full scene or the plain version
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduce && !isLite() && webglWorks()) setMode("live");
  }, []);

  // while the scene is on screen, check the page really draws smoothly; if not, every 3D section goes plain
  useEffect(() => {
    const el = trackRef.current;
    if (!ready || !el) return;
    return watchFrames(el, markLite);
  }, [ready]);

  useEffect(() => {
    if (mode !== "live") return;
    const track = trackRef.current;
    const mount = mountRef.current;
    if (!track || !mount) return;

    let dead = false;
    let engine: Descent | null = null;
    let starting = false;
    let epoch = 0;
    let cancelIdle: () => void = () => {};
    let visible = false;
    let p = 0;
    let raf = 0;
    let zone = 0;

    const compute = () => {
      raf = 0;
      const r = track.getBoundingClientRect();
      const stage = track.firstElementChild as HTMLElement | null;
      const top = stage ? parseFloat(getComputedStyle(stage).top) || 0 : 0;
      const span = Math.max(1, r.height - (stage?.offsetHeight ?? window.innerHeight));
      p = Math.min(1, Math.max(0, (top - r.top) / span));
      engine?.setProgress(p);
      if (barRef.current) barRef.current.style.transform = `scaleY(${p.toFixed(4)})`;
      const zn = zoneOf(p);
      if (zn !== zone) {
        zone = zn;
        setActive(zn);
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };

    const start = async () => {
      if (starting || engine || dead || isLite()) return;
      starting = true;
      const mine = epoch;
      try {
        const { createDescent } = await import("./engine");
        const phone = window.matchMedia("(max-width: 767px)").matches || window.matchMedia("(pointer: coarse)").matches;
        const e = await createDescent(mount, { phone, host: track });
        if (dead || mine !== epoch) {
          e.destroy();
          return;
        }
        engine = e;
        compute();
        e.setProgress(p, true);
        e.setActive(visible);
        setReady(true);
      } catch {
        if (!dead) setMode("static"); // the scene could not start: the plain version still tells the story
      } finally {
        starting = false;
      }
    };
    // Only the scene near the screen keeps its WebGL context: when the reader is far away it is released, and rebuilt
    // (between frames) when they come back. Several live contexts at once made scrolling stutter.
    const stop = () => {
      epoch++;
      cancelIdle();
      if (!engine) return;
      engine.destroy();
      engine = null;
      setReady(false);
    };

    const ioNear = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          cancelIdle();
          cancelIdle = runIdle(() => void start());
        }
      },
      { rootMargin: "900px 0px" }
    );
    const ioFar = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) stop();
      },
      { rootMargin: "1500px 0px" }
    );
    const ioVisible = new IntersectionObserver(
      ([e]) => {
        visible = !!e?.isIntersecting;
        engine?.setActive(visible);
      },
      { rootMargin: "80px 0px" }
    );
    const offLite = onLite(stop); // the layout stays; only the scene is released and the plain depth bands show
    ioNear.observe(track);
    ioFar.observe(track);
    ioVisible.observe(track);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    compute();

    return () => {
      dead = true;
      offLite();
      cancelIdle();
      ioNear.disconnect();
      ioFar.disconnect();
      ioVisible.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
      engine?.destroy();
      engine = null;
      setReady(false);
    };
  }, [mode]);

  if (mode === "static") {
    return (
      <section id="descent" aria-labelledby="descent-title" className="gv-ds gv-ds-static">
        {DESCENT_ZONES.map((z, i) => (
          <div key={z.id} className="gv-ds-band" data-zone={i}>
            <div className="gv-page">
              <ZoneCopy i={i} active live={false} />
            </div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section id="descent" aria-labelledby="descent-title" className="gv-ds gv-ds-live" data-ready={ready ? "true" : "false"}>
      <div ref={trackRef} className="gv-ds-track">
        <div className="gv-ds-stage" data-zone={active}>
          <div ref={mountRef} className="gv-ds-canvas" aria-hidden="true" />
          <div className="gv-ds-scrim" aria-hidden="true" />
          <div className="gv-ds-copies gv-page">
            {DESCENT_ZONES.map((z, i) => (
              <ZoneCopy key={z.id} i={i} active={active === i} live />
            ))}
          </div>
          <div className="gv-ds-gauge" aria-hidden="true">
            <span className="gv-ds-gauge-name">{DESCENT_GAUGE}</span>
            <span className="gv-ds-gauge-layer">
              {String(active + 1).padStart(2, "0")} / {String(N).padStart(2, "0")}
            </span>
            <span className="gv-ds-gauge-bar">
              <span ref={barRef} className="gv-ds-gauge-fill" />
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
