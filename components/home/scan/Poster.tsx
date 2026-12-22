import React from "react";
import { BOTTLES, BOTTLE_BASE, ROUTE, STREETS_X, STREETS_Y, ZONES, contourRows, featureLines, onMap, type V3 } from "./geometry";

/**
 * The still drawing of each chapter of the scan story, from the same shapes as the 3D points. It is what shows before the 3D
 * loads, and the whole picture where motion is reduced or the device cannot run it. Server rendered, decorative.
 */
const project = ([x, y, z]: V3, yaw: number) => {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const px = c * x + s * z;
  const pz = -s * x + c * z;
  const k = 5 / (5 - pz);
  return `${Math.round(200 + px * k * 130)} ${Math.round(200 - y * k * 130)}`;
};
const path = (pts: V3[], yaw = 0.3) => "M" + pts.map((p) => project(p, yaw)).join("L");

const ROWS = contourRows(27, 17).map((r) => path(r)).join("");
const LINES = featureLines().map((l) => path(l.filter((_, i) => i % 2 === 0 || i === l.length - 1))).join("");
const circle = (r: number, f: (a: number) => V3, yaw = 0) => path(Array.from({ length: 41 }, (_, i) => f((i / 40) * Math.PI * 2)), yaw);

function Face() {
  return (
    <>
      <path d={ROWS} stroke="#0057FB" strokeOpacity="0.3" strokeWidth="1.6" strokeDasharray="0.1 5" strokeLinecap="round" />
      <path d={LINES} stroke="#0A2E8A" strokeOpacity="0.8" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

const SHAPES: (() => React.ReactNode)[] = [
  () => (
    <>
      <Face />
      <circle cx="200" cy="200" r="166" stroke="#0057FB" strokeWidth="3" />
      <circle cx="200" cy="200" r="186" stroke="#0057FB" strokeOpacity="0.35" strokeWidth="8" strokeDasharray="1.5 11.5" />
    </>
  ),
  () => (
    <>
      <Face />
      <path d={circle(1, (a) => [Math.cos(a) * 0.93, 0.12, Math.sin(a) * 0.74], 0.3).concat("")} stroke="#009EFF" strokeWidth="3.5" />
      <path d="M40 182H360" stroke="#009EFF" strokeOpacity="0.35" />
    </>
  ),
  () => (
    <>
      <Face />
      {ZONES.map((z) => (
        <path key={`${z.x}-${z.y}`} d={circle(z.r, (a) => [z.x + Math.cos(a) * z.r, z.y + Math.sin(a) * z.r, 0.62], 0.3)} stroke="#009EFF" strokeWidth="3" />
      ))}
    </>
  ),
  () => (
    <>
      {BOTTLES.map((b) => {
        const side = (dir: number) => b.profile.map(([t, r]) => [b.x + dir * r, BOTTLE_BASE + t * b.h, 0] as V3);
        return (
          <g key={b.x}>
            <path d={path([...side(-1), ...side(1).reverse(), side(-1)[0]], 0)} stroke="#0057FB" strokeWidth="2.5" strokeLinejoin="round" fill="#0057FB" fillOpacity="0.07" />
          </g>
        );
      })}
      <path d={circle(1.4, (a) => [Math.cos(a) * 1.4, BOTTLE_BASE - 0.02 + Math.sin(a) * 0.14, 0])} stroke="#0057FB" strokeOpacity="0.55" strokeWidth="2" />
    </>
  ),
  () => {
    const [ex, ey] = ROUTE[ROUTE.length - 1];
    const door = project(onMap(ex, ey), 0).split(" ").map(Number);
    return (
      <>
        <path d={[...STREETS_X.map((x) => path([onMap(x, -1.2), onMap(x, 1.15)], 0)), ...STREETS_Y.map((y) => path([onMap(-1.3, y), onMap(1.3, y)], 0))].join("")} stroke="#0057FB" strokeOpacity="0.22" strokeWidth="2" />
        <path d={path(ROUTE.map(([x, y]) => onMap(x, y)), 0)} stroke="#0057FB" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        {[0.16, 0.3].map((r) => (
          <path key={r} d={circle(r, (a) => onMap(ex + Math.cos(a) * r, ey + Math.sin(a) * r))} stroke="#009EFF" strokeWidth="2" />
        ))}
        <path d={`M${door[0]} ${door[1]}c-6 -18 -26 -34 -26 -52a26 26 0 0 1 52 0c0 18 -20 34 -26 52z`} fill="#0057FB" />
        <circle cx={door[0]} cy={door[1] - 52} r="9" fill="#fff" />
      </>
    );
  },
];

export function Poster({ stage, className }: { stage: number; className?: string }) {
  const Shape = SHAPES[stage];
  return (
    <svg viewBox="0 0 400 400" fill="none" aria-hidden="true" focusable="false" className={className}>
      {Shape()}
    </svg>
  );
}
