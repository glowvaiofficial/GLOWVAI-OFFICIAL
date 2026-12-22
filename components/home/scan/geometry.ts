/**
 * The shapes of the home page scan story, as plain maths. No WebGL here, so the same shapes draw the 3D point cloud (engine.ts)
 * and the still line drawings (Poster.tsx) used before it loads and wherever motion is off.
 *
 * Units: the face is 2 units tall, centred on 0. x to the right, y up, z towards the viewer.
 * The face is an illustration of a scan, not a picture of any real person.
 */
export type V3 = [number, number, number];

const gauss = (x: number, y: number, sx: number, sy: number) => Math.exp(-((x * x) / (sx * sx) + (y * y) / (sy * sy)));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Half the width of the face at height y (an oval that narrows towards the chin). */
export function halfWidth(y: number): number {
  const t = clamp(y, -1, 1);
  const oval = Math.sqrt(Math.max(0, 1 - t * t));
  const jaw = t < 0 ? 1 - 0.3 * t * t : 1;
  return 0.78 * oval * jaw;
}

/** How far the face comes towards the viewer at (x, y): a soft dome with brows, eyes, nose, lips and chin. */
export function faceDepth(x: number, y: number): number {
  const w = halfWidth(y) || 0.0001;
  const u = clamp(x / w, -1, 1);
  let z = 0.56 * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - 0.45 * y * y);
  const ax = Math.abs(x);
  z += 0.06 * gauss(ax - 0.27, y - 0.3, 0.2, 0.055); // brow
  z -= 0.085 * gauss(ax - 0.27, y - 0.17, 0.13, 0.07); // eye socket
  z += 0.035 * gauss(ax - 0.27, y - 0.16, 0.07, 0.04); // closed lid
  const bridge = clamp((0.3 - y) / 0.52, 0, 1); // the nose grows towards its tip
  if (y > -0.3 && y < 0.34) z += (0.05 + 0.17 * bridge) * Math.exp(-((x * x) / (0.075 * 0.075))) * (y < -0.22 ? Math.exp(-((y + 0.22) ** 2) / 0.0015) : 1);
  z += 0.06 * gauss(ax - 0.085, y + 0.21, 0.05, 0.045); // nostrils
  z += 0.04 * gauss(ax - 0.42, y + 0.04, 0.18, 0.14); // cheekbone
  z += 0.075 * gauss(x, y + 0.425, 0.17, 0.035); // upper lip
  z += 0.065 * gauss(x, y + 0.52, 0.14, 0.04); // lower lip
  z -= 0.03 * gauss(x, y + 0.47, 0.2, 0.014); // lip line
  z += 0.055 * gauss(x, y + 0.79, 0.16, 0.08); // chin
  return z;
}

const onFace = (x: number, y: number, lift = 0.012): V3 => [x, y, faceDepth(x, y) + lift];

/** The lines that make the drawing read as a face: outline, brows, closed eyes, nose and lips. */
export function featureLines(): V3[][] {
  const line = (n: number, f: (t: number) => [number, number]) => Array.from({ length: n }, (_, i) => onFace(...f(i / (n - 1))));
  const lines: V3[][] = [];
  lines.push(line(90, (t) => { const a = t * Math.PI * 2; const y = Math.sin(a); return [Math.sign(Math.cos(a)) * halfWidth(y) * 0.995, y]; }));
  for (const s of [-1, 1]) {
    lines.push(line(20, (t) => [s * (0.12 + 0.32 * t), 0.29 + 0.055 * Math.sin(Math.PI * t * 0.85)]));
    lines.push(line(20, (t) => [s * (0.16 + 0.23 * t), 0.165 - 0.035 * Math.sin(Math.PI * t)]));
  }
  for (const s of [-1, 1]) lines.push(line(20, (t) => [s * (0.05 + 0.055 * t * t * t), 0.22 - 0.42 * t])); // the sides of the nose
  lines.push(line(18, (t) => [-0.105 + 0.21 * t, -0.225 - 0.035 * Math.sin(Math.PI * t)]));
  lines.push(line(26, (t) => [-0.2 + 0.4 * t, -0.47 + 0.055 * Math.sin(Math.PI * t) - 0.018 * gauss(t - 0.5, 0, 0.1, 1)]));
  lines.push(line(24, (t) => [-0.2 + 0.4 * t, -0.47 - 0.085 * Math.sin(Math.PI * t)]));
  lines.push(line(20, (t) => [-0.19 + 0.38 * t, -0.47 - 0.01 * Math.sin(Math.PI * t)]));
  return lines;
}

/** Horizontal scan contours across the face. */
export function contourRows(rows: number, perRow: number): V3[][] {
  return Array.from({ length: rows }, (_, r) => {
    const y = -0.96 + (1.92 * r) / (rows - 1);
    const w = halfWidth(y) * 0.985;
    return Array.from({ length: perRow }, (_, i) => {
      const x = -w + (2 * w * i) / (perRow - 1);
      return [x, y, faceDepth(x, y)] as V3;
    });
  });
}

/** The four places the report talks about, in the order of the four markers: hydration, texture, tone, clarity. */
export const ZONES: { x: number; y: number; r: number }[] = [
  { x: -0.3, y: 0.02, r: 0.15 },
  { x: 0.4, y: -0.16, r: 0.17 },
  { x: 0, y: 0.6, r: 0.2 },
  { x: 0, y: -0.16, r: 0.13 },
];

/* ------------------------------------------------------------------ the routine: four bottles ------------------------- */
type Bottle = { x: number; h: number; profile: [number, number][] };
/** profile: pairs of [height 0..1, radius]. Cleanser (pump), serum (dropper), moisturiser (jar), sunscreen (tube). */
export const BOTTLES: Bottle[] = [
  { x: -0.93, h: 1.45, profile: [[0, 0.2], [0.03, 0.235], [0.68, 0.235], [0.76, 0.09], [0.84, 0.09], [0.85, 0.04], [0.95, 0.04], [0.96, 0.09], [1, 0.09]] },
  { x: -0.31, h: 1.2, profile: [[0, 0.19], [0.04, 0.22], [0.58, 0.22], [0.68, 0.1], [0.72, 0.1], [0.73, 0.13], [0.84, 0.13], [0.85, 0.06], [0.98, 0.07], [1, 0.02]] },
  { x: 0.31, h: 0.68, profile: [[0, 0.24], [0.08, 0.29], [0.62, 0.29], [0.66, 0.25], [0.68, 0.3], [0.97, 0.3], [1, 0.26]] },
  { x: 0.93, h: 1.3, profile: [[0, 0.17], [0.15, 0.18], [0.16, 0.12], [0.2, 0.19], [0.75, 0.22], [0.98, 0.24], [1, 0.24]] },
];
export const BOTTLE_BASE = -0.72;

export function bottleRadius(b: Bottle, t: number): number {
  const p = b.profile;
  for (let i = 1; i < p.length; i++) {
    if (t <= p[i][0]) {
      const k = (t - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1);
      return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k;
    }
  }
  return p[p.length - 1][1];
}

/* ------------------------------------------------------------------ delivery: a small map ----------------------------- */
/** Map coordinates (mx right, my away from the viewer) to the tilted ground plane. */
export function onMap(mx: number, my: number, lift = 0): V3 {
  const tilt = 0.92; // radians
  return [mx, my * Math.cos(tilt) + lift * Math.sin(tilt) - 0.12, -my * Math.sin(tilt) + lift * Math.cos(tilt)];
}
export const STREETS_X = [-1.2, -0.72, -0.2, 0.34, 0.84, 1.2];
export const STREETS_Y = [-1.1, -0.6, -0.05, 0.5, 1.05];
/** The rider's way, store to door. */
export const ROUTE: [number, number][] = [[-0.72, -0.6], [-0.2, -0.6], [-0.2, -0.05], [0.34, -0.05], [0.34, 0.5], [0.84, 0.5]];

export function alongRoute(t: number): [number, number] {
  const lens = ROUTE.slice(1).map((p, i) => Math.hypot(p[0] - ROUTE[i][0], p[1] - ROUTE[i][1]));
  let d = clamp(t, 0, 1) * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i]) {
      const k = d / lens[i];
      return [ROUTE[i][0] + (ROUTE[i + 1][0] - ROUTE[i][0]) * k, ROUTE[i][1] + (ROUTE[i + 1][1] - ROUTE[i][1]) * k];
    }
    d -= lens[i];
  }
  return ROUTE[ROUTE.length - 1];
}
