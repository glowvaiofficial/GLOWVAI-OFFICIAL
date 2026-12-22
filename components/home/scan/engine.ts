import { Geometry, Mesh, Program, Renderer } from "ogl";
import { BOTTLES, BOTTLE_BASE, ROUTE, STREETS_X, STREETS_Y, ZONES, alongRoute, bottleRadius, contourRows, faceDepth, featureLines, halfWidth, onMap, type V3 } from "./geometry";

/**
 * One cloud of points that tells the whole story: your face with the Glow Ring around it (0), the ring scanning it (1), the four
 * places the report reads (2), the four steps of a routine (3), and the way to your door (4). `setStage` takes any value from
 * 0 to 4; the points flow from one shape to the next in the vertex shader, so scrolling costs one uniform per frame.
 */
export type ScanEngine = {
  setStage(stage: number): void;
  setActive(active: boolean): void;
  resize(): void;
  destroy(): void;
};

const rnd = (i: number, k = 1) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Pick n points spread evenly over a list. */
const spread = <T,>(list: T[], n: number): T[] => Array.from({ length: n }, (_, i) => list[Math.floor((i * list.length) / n) % list.length]);

function build(count: number) {
  const nRing = Math.round(count * 0.24);
  const nLine = Math.round(count * 0.18);
  const nSkin = count - nRing - nLine;

  const rows = contourRows(44, Math.ceil(nSkin / 44)).flat();
  const skin = spread(rows, nSkin);
  const lines = spread(featureLines().flat(), nLine);
  const face: V3[] = [...skin, ...lines];
  const nFace = face.length;

  const p: Float32Array[] = Array.from({ length: 5 }, () => new Float32Array(count * 3));
  const kind = new Float32Array(count); // 0 skin, 1 feature line, 2 ring
  const zone = new Float32Array(count);
  const seed = new Float32Array(count);
  const put = (s: number, i: number, v: V3) => p[s].set(v, i * 3);

  const bottleWeight = BOTTLES.map((b) => b.h);
  const totalWeight = bottleWeight.reduce((a, b) => a + b, 0);

  for (let i = 0; i < count; i++) {
    seed[i] = rnd(i, 3);
    const isRing = i >= nFace;
    kind[i] = isRing ? 2 : i >= nSkin ? 1 : 0;
    zone[i] = 0;

    if (!isRing) {
      const v = face[i];
      for (const s of [0, 1, 2]) put(s, i, v);
      if (ZONES.some((z) => Math.hypot(v[0] - z.x, v[1] - z.y) < z.r)) zone[i] = 1;

      // 3: bottles. Each point goes to one bottle, in proportion to its height.
      let pick = rnd(i, 5) * totalWeight;
      let bi = 0;
      while (bi < BOTTLES.length - 1 && pick > bottleWeight[bi]) pick -= bottleWeight[bi++];
      const b = BOTTLES[bi];
      // rings of points up the bottle read as glass better than noise does
      const t = Math.round(rnd(i, 7) * 34) / 34;
      const a = rnd(i, 9) * Math.PI * 2;
      const r = bottleRadius(b, t);
      put(3, i, [b.x + Math.cos(a) * r, BOTTLE_BASE + t * b.h, Math.sin(a) * r]);

      // 4: the map. Streets, the route (brighter), and a pin over the door.
      const pick4 = rnd(i, 11);
      if (pick4 < 0.56) {
        const vertical = rnd(i, 13) < 0.54;
        const t4 = rnd(i, 17);
        const mx = vertical ? STREETS_X[Math.floor(rnd(i, 19) * STREETS_X.length)] : -1.34 + 2.68 * t4;
        const my = vertical ? -1.22 + 2.4 * t4 : STREETS_Y[Math.floor(rnd(i, 19) * STREETS_Y.length)];
        put(4, i, onMap(mx + (rnd(i, 23) - 0.5) * 0.025, my + (rnd(i, 29) - 0.5) * 0.025));
      } else if (pick4 < 0.82) {
        const [mx, my] = alongRoute(rnd(i, 31));
        put(4, i, onMap(mx + (rnd(i, 37) - 0.5) * 0.06, my + (rnd(i, 41) - 0.5) * 0.06, 0.03));
        kind[i] = 1;
      } else {
        const [ex, ey] = ROUTE[ROUTE.length - 1];
        const u = rnd(i, 43) * Math.PI * 2;
        const w = Math.acos(2 * rnd(i, 47) - 1);
        const head = rnd(i, 53) < 0.7;
        const hy = rnd(i, 59);
        const rr = head ? 0.17 : 0.17 * hy * 0.8;
        const base = onMap(ex, ey);
        put(4, i, head
          ? [base[0] + Math.sin(w) * Math.cos(u) * rr, base[1] + 0.56 + Math.cos(w) * rr, base[2] + Math.sin(w) * Math.sin(u) * rr]
          : [base[0] + Math.cos(u) * rr, base[1] + hy * 0.44, base[2] + Math.sin(u) * rr]);
        kind[i] = 1;
      }
    } else {
      const j = i - nFace;
      const a = rnd(i, 2) * Math.PI * 2;
      const thick = (rnd(i, 4) - 0.5) * 0.035;
      // 0: the Glow Ring around the face, with a finer outer ring of measuring ticks
      const tick = j % 5 === 0;
      const tickA = Math.round((a / (Math.PI * 2)) * 90) * ((Math.PI * 2) / 90);
      const r0 = tick ? 1.4 + rnd(i, 6) * 0.07 : 1.27 + thick;
      const a0 = tick ? tickA : a;
      put(0, i, [Math.cos(a0) * r0, Math.sin(a0) * r0, thick]);
      // 1: a flat ring that the shader sweeps up and down
      put(1, i, [Math.cos(a) * (1 + thick), thick, Math.sin(a) * (1 + thick)]);
      // 2: four small rings on the four places
      const z = ZONES[j % 4];
      const x2 = z.x + Math.cos(a) * z.r;
      const y2 = z.y + Math.sin(a) * z.r;
      put(2, i, [x2, y2, faceDepth(Math.max(-halfWidth(y2), Math.min(halfWidth(y2), x2)), y2) + 0.09]);
      // 3: the floor the bottles stand on
      const r3 = j % 3 === 0 ? 1.45 : 1.36 + thick;
      put(3, i, [Math.cos(a) * r3, BOTTLE_BASE - 0.02 + thick * 0.3, Math.sin(a) * r3 * 0.42]);
      // 4: rings spreading from the door
      const [ex, ey] = ROUTE[ROUTE.length - 1];
      const r4 = [0.14, 0.27, 0.42][j % 3] + thick * 0.5;
      put(4, i, onMap(ex + Math.cos(a) * r4, ey + Math.sin(a) * r4, 0.02));
    }
  }
  return { p, kind, zone, seed };
}

const vertex = /* glsl */ `
attribute vec3 p0;
attribute vec3 p1;
attribute vec3 p2;
attribute vec3 p3;
attribute vec3 p4;
attribute vec3 meta; // kind, zone, seed
uniform float uStage;
uniform float uTime;
uniform float uIntro;
uniform vec2 uCenter;
uniform vec2 uUnit;
uniform vec2 uPointer;
uniform float uSize;
varying float vAlpha;
varying float vLight;
varying float vDepth;
varying float vLine;

float ease(float t) { return t * t * (3.0 - 2.0 * t); }

void main() {
  float kind = meta.x;
  float seed = meta.z;
  float isRing = step(1.5, kind);
  float scanY = sin(uTime * 1.25) * 0.94;

  // the scanning ring: follow the width of the face at its height
  vec3 s1 = p1;
  if (isRing > 0.5) {
    float w = 0.78 * sqrt(max(0.0, 1.0 - scanY * scanY)) + 0.16;
    s1 = vec3(p1.x * w, scanY + p1.y, p1.z * (w * 0.8));
  }
  vec3 s0 = p0;
  if (isRing > 0.5) {
    float a = uTime * 0.12;
    s0.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p0.xy;
  }

  // flow from one shape to the next, each point a little after the other
  float st = clamp(uStage, 0.0, 4.0);
  float from = min(floor(st), 3.0);
  float t = ease(clamp((st - from - seed * 0.35) / 0.65, 0.0, 1.0));
  vec3 a3 = from < 0.5 ? s0 : from < 1.5 ? s1 : from < 2.5 ? p2 : p3;
  vec3 b3 = from < 0.5 ? s1 : from < 1.5 ? p2 : from < 2.5 ? p3 : p4;
  vec3 pos = mix(a3, b3, t);
  float flight = sin(t * 3.14159);
  pos += vec3(sin(seed * 41.0), cos(seed * 57.0), sin(seed * 23.0)) * flight * 0.32;

  // the first moment: the face settles into focus, close to the drawing it replaces
  float g = ease(clamp(uIntro * 1.4 - seed * 0.4, 0.0, 1.0));
  pos += vec3(sin(seed * 91.0), cos(seed * 37.0), sin(seed * 67.0)) * (1.0 - g) * 0.3;

  // turn: a slow look from side to side, more for the face, little for the map
  float face = 1.0 - smoothstep(2.4, 3.0, st);
  float yaw = sin(uTime * 0.45) * 0.34 * face + sin(uTime * 0.5) * 0.3 * (1.0 - face) * (1.0 - smoothstep(3.2, 4.0, st)) + uPointer.x * 0.3;
  float pitch = uPointer.y * 0.14;
  float c = cos(yaw), sn = sin(yaw);
  pos.xz = vec2(c * pos.x + sn * pos.z, -sn * pos.x + c * pos.z);
  float cp = cos(pitch), sp = sin(pitch);
  pos.yz = vec2(cp * pos.y - sp * pos.z, sp * pos.y + cp * pos.z);

  float persp = 5.0 / (5.0 - pos.z);
  gl_Position = vec4(uCenter + pos.xy * persp * uUnit, 0.0, 1.0);

  // what glows: the line the ring is reading, and the four places
  float scanning = 1.0 - smoothstep(0.0, 0.6, abs(st - 1.0));
  float reading = 1.0 - smoothstep(0.0, 0.6, abs(st - 2.0));
  float band = scanning * (1.0 - smoothstep(0.02, 0.17, abs(p1.y - scanY))) * (1.0 - isRing);
  float zoneLight = reading * meta.y * (1.0 - isRing);
  float route = smoothstep(3.6, 4.0, st) * step(0.5, kind) * (1.0 - isRing);
  float wave = route * pow(0.5 + 0.5 * sin(pos.x * 5.0 + pos.y * 4.0 - uTime * 3.0), 6.0);
  vLight = clamp(band + zoneLight * (0.75 + 0.25 * sin(uTime * 2.4)) + wave + isRing * 0.25, 0.0, 1.0);

  vLine = step(0.5, kind) * (1.0 - isRing) * face;
  vDepth = clamp(pos.z * 0.9 + 0.45, 0.0, 1.0);
  float a = isRing > 0.5 ? 0.85 : kind > 0.5 ? 1.0 : 0.2 + 0.45 * vDepth;
  vAlpha = a * g * (1.0 - flight * 0.25);
  float size = isRing > 0.5 ? 1.05 : kind > 0.5 ? 1.45 : 0.9;
  gl_PointSize = uSize * size * persp * (1.0 + band * 0.9 + zoneLight * 0.5 + wave * 0.5);
}
`;

const fragment = /* glsl */ `
precision highp float;
varying float vAlpha;
varying float vLight;
varying float vDepth;
varying float vLine;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float m = 1.0 - smoothstep(0.34, 0.5, length(d));
  if (m < 0.02) discard;
  vec3 deep = vec3(0.039, 0.180, 0.541);
  vec3 blue = vec3(0.0, 0.341, 0.984);
  vec3 bright = vec3(0.0, 0.62, 1.0);
  vec3 col = mix(mix(deep, blue, vDepth), bright, vLight);
  col = mix(col, deep * 0.8, vLine * (1.0 - vLight));
  float a = mix(vAlpha, 1.0, vLight) * m;
  gl_FragColor = vec4(col * a, a);
}
`;

export function createScanEngine(host: HTMLElement, opts: { onLost: () => void; still?: boolean }): ScanEngine | null {
  let renderer: Renderer;
  try {
    const phone = window.matchMedia("(max-width: 1023px)").matches;
    renderer = new Renderer({ alpha: true, premultipliedAlpha: true, antialias: false, depth: false, dpr: Math.min(window.devicePixelRatio || 1, phone ? 1.6 : 1.5), powerPreference: "low-power" });
  } catch {
    return null;
  }
  const gl = renderer.gl;
  if (!gl) return null;
  const canvas = gl.canvas as HTMLCanvasElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.appendChild(canvas);
  gl.clearColor(0, 0, 0, 0);

  const weak = (navigator.hardwareConcurrency || 8) <= 4;
  const phone = window.matchMedia("(max-width: 1023px)").matches;
  const count = phone ? (weak ? 4200 : 6500) : weak ? 7000 : 11000;
  const data = build(count);
  const meta = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) meta.set([data.kind[i], data.zone[i], data.seed[i]], i * 3);

  const geometry = new Geometry(gl, {
    p0: { size: 3, data: data.p[0] },
    p1: { size: 3, data: data.p[1] },
    p2: { size: 3, data: data.p[2] },
    p3: { size: 3, data: data.p[3] },
    p4: { size: 3, data: data.p[4] },
    meta: { size: 3, data: meta },
  });
  const program = new Program(gl, {
    vertex,
    fragment,
    transparent: true,
    depthTest: false,
    uniforms: {
      uStage: { value: 0 },
      uTime: { value: 0 },
      uIntro: { value: 0 },
      uCenter: { value: [0, 0] },
      uUnit: { value: [0.4, 0.4] },
      uPointer: { value: [0, 0] },
      uSize: { value: 2 },
    },
  });
  program.setBlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const mesh = new Mesh(gl, { geometry, program, mode: gl.POINTS, frustumCulled: false });

  let target = 0;
  let stage = 0;
  let active = false;
  let raf = 0;
  let last = 0;
  let time = 0;
  let intro = 0;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    // Where the shape sits: above the words on narrow screens, to the right of them on wide ones.
    const wide = w >= 1024;
    const cx = wide ? Math.min(w * 0.72, w / 2 + 340) : w / 2;
    const cy = wide ? h * 0.52 : h * 0.232;
    const unit = wide ? Math.min(w * 0.16, h * 0.3) : Math.min(w * 0.31, h * 0.133);
    program.uniforms.uCenter.value = [(cx / w) * 2 - 1, 1 - (cy / h) * 2];
    program.uniforms.uUnit.value = [(unit / w) * 2, (unit / h) * 2];
    program.uniforms.uSize.value = Math.max(1.4, unit * 0.0115) * renderer.dpr;
    draw();
  };

  const draw = () => {
    program.uniforms.uStage.value = stage;
    program.uniforms.uTime.value = time;
    program.uniforms.uIntro.value = intro;
    program.uniforms.uPointer.value = [pointer.x, pointer.y];
    renderer.render({ scene: mesh });
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
    last = now;
    time += dt;
    intro = Math.min(1, intro + dt / 1.5);
    stage += (target - stage) * Math.min(1, dt * 7);
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 4);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 4);
    draw();
  };

  const run = (on: boolean) => {
    if (on && !raf) {
      last = 0;
      raf = requestAnimationFrame(tick);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const onVisibility = () => run(active && !document.hidden);
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    pointer.tx = e.clientX / window.innerWidth - 0.5;
    pointer.ty = e.clientY / window.innerHeight - 0.5;
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    run(false);
    opts.onLost();
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pointermove", onPointer, { passive: true });
  canvas.addEventListener("webglcontextlost", onLost);
  resize();

  return {
    setStage: (s) => {
      target = s;
    },
    setActive: (a) => {
      active = a;
      onVisibility();
    },
    resize,
    destroy: () => {
      run(false);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    },
  };
}
