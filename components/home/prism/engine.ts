import { Renderer, Camera, Transform, Plane, Program, Mesh, Texture } from "ogl";

/**
 * PRISM cloth engine for the GLOW VAI "Your routine" section. Adapted from the Prism template (smartduke.studio).
 *
 * Every element marked data-prism="<image index>" inside the root becomes a WebGL plane pinned to its rect: it bows with
 * scroll speed, ripples under the pointer, carries a soft blue grade and grain, and rounds its own corners. The element
 * marked data-prism-melt melts through the first `meltCount` images on its own clock. The page keeps all text and links in
 * the DOM; this only draws the photographs. One small canvas, sized to the screen, sticks inside the section.
 */

export interface PrismImage {
  src: string;
  w: number;
  h: number;
  focus: [number, number];
}

export interface PrismEngineOptions {
  images: PrismImage[];
  meltCount: number;
  stage: string; // #rrggbb, the pale blue the photographs fade toward
  mount: HTMLElement;
  onSlide?: (index: number) => void;
  onLost?: () => void;
}

export interface PrismEngine {
  destroy: () => void;
}

const MAX_SIDE = 1600;

const VERT = /* glsl */ `
attribute vec2 uv;
attribute vec3 position;
uniform mat4 modelViewMatrix;
uniform mat4 projectionMatrix;
uniform float uVel;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  p.y += sin(uv.x * 3.14159) * uVel * -0.03;
  p.x += sin(uv.y * 3.14159) * uVel * -0.008;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uFrom;
uniform sampler2D uTo;
uniform float uMix;
uniform float uTime;
uniform float uVel;
uniform float uHover;
uniform vec2  uMouse;
uniform vec2  uPlane;
uniform vec4  uImg;   // from w, from h, to w, to h
uniform vec4  uFoc;   // from focus xy, to focus xy
uniform float uRadius;
uniform vec3  uStage;
varying vec2 vUv;

float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for (int k = 0; k < 4; k++) { v += a * n2(p); p *= 2.03; a *= 0.5; }
  return v;
}

// cover-fit the photo in the plane, keeping its focus point in view (focus 0,0 = top-left, GL v points up)
vec2 coverUv(vec2 uv, vec2 img, vec2 foc) {
  float rP = uPlane.x / uPlane.y;
  float rI = img.x / img.y;
  vec2 s = rP > rI ? vec2(1.0, rI / rP) : vec2(rP / rI, 1.0);
  vec2 off = vec2((1.0 - s.x) * foc.x, (1.0 - s.y) * (1.0 - foc.y));
  return uv * s + off;
}

void main() {
  vec2 p0 = (vUv - 0.5) * uPlane;
  vec2 q = abs(p0) - uPlane * 0.5 + uRadius;
  float sdf = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
  float alpha = 1.0 - smoothstep(-1.0, 0.5, sdf);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }

  vec2 uv = vUv;
  float d = distance(vUv, uMouse);
  float ring = sin(d * 30.0 - uTime * 3.2) * exp(-d * 5.0) * uHover;
  uv += normalize(vUv - uMouse + 1e-4) * ring * 0.012;

  float field = fbm(uv * 3.0 + vec2(uTime * 0.04, -uTime * 0.03));
  float front = smoothstep(uMix - 0.42, uMix + 0.42, field * 0.6 + vUv.y * 0.4);
  float melt = 1.0 - front;
  float pull = sin(melt * 3.14159) * 0.04;
  vec2 warp = vec2(0.0, 1.0) * pull * (field - 0.5) * 2.0;

  float split = clamp(abs(uVel) * 0.004 + pull * 0.05 + abs(ring) * 0.12, 0.0, 0.005);
  vec2 sdir = vec2(0.0, 1.0);
  vec2 ua = coverUv(uv, uImg.xy, uFoc.xy) + warp;
  vec2 ub = coverUv(uv, uImg.zw, uFoc.zw) - warp * 0.6;

  vec3 a, b;
  a.r = texture2D(uFrom, ua + sdir * split).r;
  a.g = texture2D(uFrom, ua).g;
  a.b = texture2D(uFrom, ua - sdir * split).b;
  b.r = texture2D(uTo, ub + sdir * split).r;
  b.g = texture2D(uTo, ub).g;
  b.b = texture2D(uTo, ub - sdir * split).b;
  vec3 col = mix(a, b, melt);

  // the grade: clean, a little cool, so photographs with warm and green rooms sit on the same pale blue stage
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 0.9);
  col = (col - 0.5) * 1.05 + 0.5;
  col = mix(col, col * vec3(0.95, 0.975, 1.03) + vec3(0.0, 0.012, 0.035), 0.6);
  col = mix(col, uStage, 0.07 * (1.0 - l * 0.5));

  float edge = smoothstep(0.44, 0.5, melt) - smoothstep(0.5, 0.56, melt);
  col += vec3(0.55, 0.72, 1.0) * edge * 0.16;

  col += (h21(vUv * uPlane + uTime) - 0.5) * 0.026;
  float vig = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x)
            * smoothstep(0.0, 0.05, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
  col = mix(uStage, col, mix(0.9, 1.0, vig));

  gl_FragColor = vec4(col * alpha, alpha);
}
`;

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", ""), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

type Item = {
  el: HTMLElement;
  mesh: Mesh;
  program: Program;
  imgIdx: number;
  isMelt: boolean;
  hover: number;
  hoverT: number;
  mouse: [number, number];
  cleanup: () => void;
};

export function createPrism(root: HTMLElement, opts: PrismEngineOptions): PrismEngine | null {
  const { images, meltCount, mount } = opts;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced) return null;

  const phone = window.innerWidth < 768;
  let renderer: Renderer;
  try {
    renderer = new Renderer({
      dpr: Math.min(window.devicePixelRatio || 1, phone ? 1.25 : 1.5),
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: "default",
    });
  } catch {
    return null;
  }
  const gl = renderer.gl;
  if (!gl) return null;
  gl.clearColor(0, 0, 0, 0);
  gl.canvas.style.cssText = "display:block;width:100%;height:100%;";
  mount.appendChild(gl.canvas);

  const camera = new Camera(gl);
  const scene = new Transform();
  const stage = hex(opts.stage);

  let destroyed = false;
  const items: Item[] = [];
  const loaded: boolean[] = images.map(() => false);
  const isReady = (it: Item) => loaded[it.imgIdx] && (!it.isMelt || loaded[(it.imgIdx + 1) % meltCount]);

  // textures: each photo is loaded once, shrunk if it is bigger than MAX_SIDE, and shared by every plane
  const textures = images.map((im, i) => {
    const t = new Texture(gl, {
      generateMipmaps: renderer.isWebgl2,
      minFilter: renderer.isWebgl2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR,
    });
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (destroyed) return;
      let src: TexImageSource = img;
      const big = Math.max(img.naturalWidth, img.naturalHeight);
      if (big > MAX_SIDE) {
        const k = MAX_SIDE / big;
        const c = document.createElement("canvas");
        c.width = Math.round(img.naturalWidth * k);
        c.height = Math.round(img.naturalHeight * k);
        c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
        src = c;
      }
      t.image = src as HTMLImageElement;
      loaded[i] = true;
      items.forEach((it) => {
        if (isReady(it)) it.el.setAttribute("data-gl-ready", "");
      });
    };
    img.src = im.src;
    return t;
  });

  const geometry = new Plane(gl, { width: 1, height: 1, widthSegments: 20, heightSegments: 20 });

  root.querySelectorAll<HTMLElement>("[data-prism]").forEach((el) => {
    const imgIdx = Math.max(0, Math.min(images.length - 1, Number(el.dataset.prism) || 0));
    const isMelt = el.hasAttribute("data-prism-melt");
    const toIdx = isMelt ? (imgIdx + 1) % meltCount : imgIdx;
    const a = images[imgIdx];
    const b = images[toIdx];
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      transparent: true,
      depthTest: false,
      cullFace: false,
      uniforms: {
        uFrom: { value: textures[imgIdx] },
        uTo: { value: textures[toIdx] },
        uMix: { value: 0 },
        uTime: { value: 0 },
        uVel: { value: 0 },
        uHover: { value: 0 },
        uMouse: { value: [0.5, 0.5] },
        uPlane: { value: [1, 1] },
        uImg: { value: [a.w, a.h, b.w, b.h] },
        uFoc: { value: [a.focus[0], a.focus[1], b.focus[0], b.focus[1]] },
        uRadius: { value: radius },
        uStage: { value: stage },
      },
    });
    const mesh = new Mesh(gl, { geometry, program });
    mesh.visible = false;
    mesh.setParent(scene);
    const item: Item = { el, mesh, program, imgIdx, isMelt, hover: 0, hoverT: 0, mouse: [0.5, 0.5], cleanup: () => {} };
    const enter = () => (item.hoverT = 1);
    const leave = () => (item.hoverT = 0);
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      item.mouse = [(e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height];
      item.hoverT = 1;
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointercancel", leave);
    el.addEventListener("pointermove", move);
    item.cleanup = () => {
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointercancel", leave);
      el.removeEventListener("pointermove", move);
      el.removeAttribute("data-gl-ready");
    };
    items.push(item);
  });

  const melt = items.find((it) => it.isMelt) ?? null;
  let meltFrom = 0;
  let meltStart = 1.6;
  let lastSlide = 0;
  const MELT_EVERY = 4.8;
  const MELT_LEN = 1.7;

  let w = 1;
  let h = 1;
  const resize = () => {
    w = Math.max(1, mount.offsetWidth);
    h = Math.max(1, mount.offsetHeight);
    renderer.setSize(w, h);
    camera.orthographic({ left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: -100, far: 100 });
  };
  resize();
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(mount);
  window.addEventListener("resize", resize);

  let vel = 0;
  let lastY = window.scrollY;
  let t = 0;
  let raf = 0;
  let last = performance.now();
  let inView = true;
  let tabVisible = !document.hidden;
  let running = false;

  const tick = () => {
    raf = requestAnimationFrame(tick);
    const now = performance.now();
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    t += dt;

    const y = window.scrollY;
    const raw = Math.max(-60, Math.min(60, y - lastY));
    lastY = y;
    vel += (raw * 0.1 - vel) * 0.09;
    const v = Math.max(-4, Math.min(4, vel));

    if (melt && isReady(melt)) {
      const local = t - meltStart;
      if (local >= 0) {
        const k = Math.min(1, local / MELT_LEN);
        melt.program.uniforms.uMix.value = k * k * (3 - 2 * k);
        const shown = k > 0.5 ? (meltFrom + 1) % meltCount : meltFrom;
        if (shown !== lastSlide) {
          lastSlide = shown;
          opts.onSlide?.(shown);
        }
        const next = (meltFrom + 2) % meltCount;
        if (local > MELT_EVERY && loaded[next]) {
          meltFrom = (meltFrom + 1) % meltCount;
          const a = images[meltFrom];
          const b = images[(meltFrom + 1) % meltCount];
          const u = melt.program.uniforms;
          u.uFrom.value = textures[meltFrom];
          u.uTo.value = textures[(meltFrom + 1) % meltCount];
          u.uImg.value = [a.w, a.h, b.w, b.h];
          u.uFoc.value = [a.focus[0], a.focus[1], b.focus[0], b.focus[1]];
          u.uMix.value = 0;
          meltStart = t;
        }
      }
    }

    const m = mount.getBoundingClientRect();
    for (const it of items) {
      const r = it.el.getBoundingClientRect();
      const visible = isReady(it) && r.bottom > m.top - 120 && r.top < m.bottom + 120 && r.width > 0;
      it.mesh.visible = visible;
      if (!visible) continue;
      it.mesh.scale.set(r.width, r.height, 1);
      it.mesh.position.set(r.left - m.left + r.width / 2 - w / 2, h / 2 - (r.top - m.top + r.height / 2), 0);
      it.hover += (it.hoverT - it.hover) * 0.07;
      const u = it.program.uniforms;
      u.uPlane.value = [r.width, r.height];
      u.uTime.value = t;
      u.uVel.value = v;
      u.uHover.value = it.hover;
      u.uMouse.value[0] += (it.mouse[0] - u.uMouse.value[0]) * 0.12;
      u.uMouse.value[1] += (it.mouse[1] - u.uMouse.value[1]) * 0.12;
    }
    renderer.render({ scene, camera });
  };

  const sync = () => {
    const should = inView && tabVisible && !destroyed;
    if (should && !running) {
      running = true;
      last = performance.now();
      lastY = window.scrollY;
      raf = requestAnimationFrame(tick);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };
  const io =
    typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(
          ([e]) => {
            inView = !!e?.isIntersecting;
            sync();
          },
          { rootMargin: "120px 0px" },
        )
      : null;
  io?.observe(root);
  const onVis = () => {
    tabVisible = !document.hidden;
    sync();
  };
  document.addEventListener("visibilitychange", onVis);
  const onLost = (e: Event) => {
    e.preventDefault();
    destroy();
    opts.onLost?.();
  };
  gl.canvas.addEventListener("webglcontextlost", onLost);
  sync();

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    running = false;
    cancelAnimationFrame(raf);
    io?.disconnect();
    ro?.disconnect();
    window.removeEventListener("resize", resize);
    document.removeEventListener("visibilitychange", onVis);
    gl.canvas.removeEventListener("webglcontextlost", onLost);
    items.forEach((it) => it.cleanup());
    try {
      textures.forEach((tx) => gl.deleteTexture(tx.texture));
      items.forEach((it) => gl.deleteProgram(it.program.program));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      /* the context is already gone */
    }
    gl.canvas.remove();
  }

  return { destroy };
}
