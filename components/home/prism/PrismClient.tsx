"use client";

import { runIdle } from "@/lib/idle";
import { isLite, markLite, onLite, watchFrames } from "@/lib/gl-governor";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { PRISM_COLORS, PRISM_COPY, PRISM_WIDE, type PrismItem } from "@/config/prism";
import { getAssetPath } from "@/lib/utils";
import "./prism.css";

/**
 * The markup is the static version: real <img> tags, text and links. The cloth engine (ogl) is fetched only when the section
 * is about to scroll into view, and only where WebGL works and motion is allowed. It then draws the photographs over the
 * same boxes, so nothing moves when it starts.
 */
export function PrismClient({ items }: { items: PrismItem[] }) {
  const rootRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [live, setLive] = useState(false);
  const [lite, setLite] = useState(false);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setNear(true); return; }
    // near: build the scene; far: release its WebGL context (the engine draws over the same boxes, so the layout does not change)
    const io = new IntersectionObserver(([e]) => { if (e?.isIntersecting) setNear(true); }, { rootMargin: "700px 0px" });
    const far = new IntersectionObserver(([e]) => { if (!e?.isIntersecting) setNear(false); }, { rootMargin: "1500px 0px" });
    io.observe(el);
    far.observe(el);
    return () => { io.disconnect(); far.disconnect(); };
  }, []);

  useEffect(() => {
    if (!near || lite) return;
    const stage = stageRef.current;
    const mount = glRef.current;
    if (!stage || !mount) return;
    let cancelled = false;
    let engine: { destroy: () => void } | null = null;
    // build the scene between frames, not in the middle of a scroll
    const cancelIdle = runIdle(() => { import("./engine")
      .then((m) => {
        if (cancelled) return;
        const images = [
          ...items.map((i) => ({ src: getAssetPath(i.src), w: i.w, h: i.h, focus: i.focus })),
          { src: getAssetPath(PRISM_WIDE.src), w: PRISM_WIDE.w, h: PRISM_WIDE.h, focus: PRISM_WIDE.focus },
        ];
        engine = m.createPrism(stage, {
          images,
          meltCount: items.length,
          stage: PRISM_COLORS.stage,
          mount,
          onSlide: setIdx,
          onLost: () => setLive(false),
        });
        setLive(!!engine);
      })
      .catch(() => setLive(false)); });
    return () => { cancelled = true; cancelIdle(); engine?.destroy(); setLive(false); };
  }, [near, items, lite]);

  // slow device: the plain grid of the same products stays, the cloth scene is released
  useEffect(() => { setLite(isLite()); return onLite(() => setLite(true)); }, []);
  useEffect(() => {
    const el = rootRef.current;
    if (!live || !el) return;
    return watchFrames(el, markLite);
  }, [live]);

  const cur = items[idx] ?? items[0];

  return (
    <section ref={rootRef} aria-labelledby="prism-title" className={`gv-pr${live ? " gv-pr-live" : ""}`}>
      <div className="gv-page">
        <div ref={stageRef} className="gv-pr-stage">
          <div ref={glRef} className="gv-pr-gl" aria-hidden="true" />

          <div className="gv-pr-body">
          <div className="gv-pr-head">
            <p className="gv-pr-eyebrow">{PRISM_COPY.eyebrow}</p>
            <h2 id="prism-title" className="gv-pr-title">{PRISM_COPY.title}</h2>
            <p className="gv-pr-lede">{PRISM_COPY.lede}</p>
          </div>

          <div className="gv-pr-window" data-prism="0" data-prism-melt>
            <img src={getAssetPath(items[0].src)} alt={items[0].alt} width={items[0].w} height={items[0].h} loading="lazy" decoding="async" style={{ objectPosition: `${items[0].focus[0] * 100}% ${items[0].focus[1] * 100}%` }} />
            <div className="gv-pr-cap">
              <Link href={cur.href} className="gv-pr-capLink">
                <span className="gv-pr-capName">{cur.name}</span>
                <span className="gv-pr-capMeta">{cur.brand} · {cur.size}</span>
              </Link>
              <span className="gv-pr-count" aria-hidden="true">{String(idx + 1).padStart(2, "0")} / {String(items.length).padStart(2, "0")}</span>
            </div>
          </div>

          <ul className="gv-pr-grid">
            {items.map((p, i) => (
              <li key={p.slug}>
                <Link href={p.href} className="gv-pr-card">
                  <span className="gv-pr-plate" data-prism={i}>
                    <img src={getAssetPath(p.src)} alt={p.alt} width={p.w} height={p.h} loading="lazy" decoding="async" />
                  </span>
                  <span className="gv-pr-name">{p.name}</span>
                  <span className="gv-pr-meta">{p.brand} · {p.size}</span>
                </Link>
              </li>
            ))}
          </ul>

          <figure className="gv-pr-wide" data-prism={items.length}>
            <img src={getAssetPath(PRISM_WIDE.src)} alt={PRISM_COPY.wideAlt} width={PRISM_WIDE.w} height={PRISM_WIDE.h} loading="lazy" decoding="async" />
          </figure>

          <div className="gv-pr-foot">
            <p>{PRISM_COPY.wideLine}</p>
            <Link href={PRISM_COPY.shopAll.href} className="gv-pr-shop">{PRISM_COPY.shopAll.label}</Link>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
}
