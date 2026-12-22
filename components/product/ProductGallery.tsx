"use client";

import React, { useRef, useState } from "react";
import Image from "next/image";
import { focusRing } from "@/components/home/shared";
import { Tilt } from "./Tilt";

/**
 * The product pictures: swipe on a phone, or pick a view from the thumbnails. `badge` sits over the picture.
 */
export function ProductGallery({ name, images, badge }: { name: string; images: string[]; badge?: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const many = images.length > 1;

  const show = (index: number) => {
    const el = track.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: index * el.clientWidth, behavior: still ? "auto" : "smooth" });
    setActive(index);
  };

  return (
    <div className="space-y-5">
      <Tilt max={4}>
        <div className="gv-ring relative aspect-square w-full overflow-hidden rounded-[28px] bg-[radial-gradient(circle_at_30%_25%,#ffffff,#DCE5FF_75%)] sm:aspect-[4/5] sm:rounded-[32px]">
          <div
            ref={track}
            onScroll={(e) => {
              const el = e.currentTarget;
              if (el.clientWidth) setActive(Math.round(el.scrollLeft / el.clientWidth));
            }}
            className="no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
          >
            {images.map((src, idx) => (
              <div key={src} className="relative h-full w-full shrink-0 snap-center">
                <Image
                  src={src}
                  alt={idx === 0 ? name : `${name}, view ${idx + 1}`}
                  fill
                  priority={idx === 0}
                  sizes="(max-width: 1024px) 100vw, 60vw"
                  className="object-cover"
                />
              </div>
            ))}
          </div>
          {badge && (
            <span className="gv-ring-soft absolute left-4 top-4 rounded-full bg-white px-3.5 py-1.5 font-mono text-xs font-medium uppercase tracking-[0.1em] text-brand">
              {badge}
            </span>
          )}
        </div>
      </Tilt>
      {many && (
        <ul className="flex flex-wrap justify-center gap-4 px-1 lg:justify-start">
          {images.map((src, idx) => (
            <li key={src}>
              <button
                type="button"
                onClick={() => show(idx)}
                aria-label={`Show view ${idx + 1} of ${images.length}`}
                aria-current={active === idx ? "true" : undefined}
                className={`relative block h-[72px] w-[72px] overflow-hidden rounded-full border-2 bg-white transition-[border-color,opacity] duration-200 sm:h-20 sm:w-20 ${focusRing} ${
                  active === idx ? "border-brand" : "border-transparent opacity-70 hover:opacity-100"
                }`}
              >
                <Image src={src} alt="" fill sizes="80px" className="object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
