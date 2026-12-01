import * as THREE from "three";

/**
 * Particle engine for "Your skin, in light". Adapted from the Nova template (smartduke.studio): one cloud of particles,
 * five target shapes, a vertex shader that blends the current pair and a random per-particle delay so a change sweeps
 * through the cloud like liquid. The page only calls setProgress (0..4: the stage the cloud is at, fractions in between).
 * No third-party scroll code: the caller measures the section and feeds the number in.
 */

export interface NovaOptions {
  canvas: HTMLCanvasElement;
  count: number;
  maxDpr: number;
  phone: boolean;
  colors: { brand: string; pale: string };
  reduced: boolean;
}

export interface NovaEngine {
  setProgress(p: number): void;
  resize(): void;
  setActive(on: boolean): void;
  destroy(): void;
}

const LAST = 4;
const TAU = Math.PI * 2;
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;

// 0. scattered dust
function dust(n: number): Float32Array {
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = (Math.random() * 2 - 1) * 26 + gauss() * 4;
    a[i * 3 + 1] = (Math.random() * 2 - 1) * 15 + gauss() * 3;
    a[i * 3 + 2] = (Math.random() * 2 - 1) * 14;
  }
  return a;
}

// 1. the Glow Ring: a bright thin ring with two fainter rings and a soft haze, tilted a little like a halo
function ring(n: number): Float32Array {
  const a = new Float32Array(n * 3);
  const t = 0.38, c = Math.cos(t), s = Math.sin(t);
  for (let i = 0; i < n; i++) {
    const k = Math.random();
    const ang = Math.random() * TAU;
    let r: number, tube: number, z = 0;
    if (k < 0.58) { r = 10.5; tube = 0.55; }
    else if (k < 0.78) { r = 7.4; tube = 0.28; }
    else if (k < 0.9) { r = 13.2; tube = 0.3; }
    else { r = Math.sqrt(Math.random()) * 9; tube = 0.1; z = gauss() * 0.6; }
    const rr = r + gauss() * tube;
    const x = rr * Math.cos(ang), y = rr * Math.sin(ang), zz = z + gauss() * tube * 1.6;
    a[i * 3] = x;
    a[i * 3 + 1] = y * c - zz * s;
    a[i * 3 + 2] = y * s + zz * c;
  }
  return a;
}

// 2. the face lens: oval outline, scan lines, brows, eyes, nose and lips on a gentle dome
const FRX = 7.4, FRY = 10.2;
function face(n: number): Float32Array {
  const a = new Float32Array(n * 3);
  const dome = (x: number, y: number) => 3.4 * Math.sqrt(Math.max(1 - (x / FRX) ** 2 - (y / FRY) ** 2, 0));
  const put = (i: number, x: number, y: number, j = 0.07) => {
    const jx = x + gauss() * j, jy = y + gauss() * j;
    a[i * 3] = jx; a[i * 3 + 1] = jy; a[i * 3 + 2] = dome(jx, jy) + gauss() * j;
  };
  for (let i = 0; i < n; i++) {
    const k = Math.random();
    if (k < 0.2) {
      const t = Math.random() * TAU;
      put(i, FRX * Math.cos(t), FRY * Math.sin(t), 0.1);
    } else if (k < 0.55) {
      const row = Math.floor(Math.random() * 15);
      const y = -FRY * 0.92 + (row / 14) * FRY * 1.84;
      const hw = FRX * Math.sqrt(Math.max(1 - (y / FRY) ** 2, 0));
      put(i, (Math.random() * 2 - 1) * hw, y, 0.05);
    } else if (k < 0.68) {
      const col = Math.floor(Math.random() * 7) - 3;
      const x0 = col * FRX * 0.26;
      const hh = FRY * Math.sqrt(Math.max(1 - (x0 / FRX) ** 2, 0));
      put(i, x0, (Math.random() * 2 - 1) * hh, 0.05);
    } else if (k < 0.78) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const t = Math.random() * TAU;
      put(i, side * 2.9 + 1.5 * Math.cos(t), 2.5 + 0.6 * Math.sin(t), 0.06);
    } else if (k < 0.85) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const u = Math.random();
      put(i, side * (1.4 + u * 3.2), 4.3 + 0.5 * Math.sin(u * Math.PI), 0.06);
    } else if (k < 0.92) {
      const u = Math.random();
      if (Math.random() < 0.55) put(i, 0.25 * (u - 0.5), 2.6 - u * 5, 0.06);
      else put(i, (Math.random() * 2 - 1) * 1.2, -2.5 + gauss() * 0.15, 0.06);
    } else {
      const t = Math.random() * TAU;
      put(i, 2.3 * Math.cos(t), -5.6 + 0.85 * Math.sin(t) * (Math.sin(t) > 0 ? 0.7 : 1), 0.06);
    }
  }
  return a;
}

// 3. a serum drop: round base, tapering to a tip, glowing inside, with a ripple underneath
function drop(n: number): Float32Array {
  const a = new Float32Array(n * 3);
  const R = 6.5, CY = -4.5, TOP = 11;
  for (let i = 0; i < n; i++) {
    const k = Math.random();
    if (k < 0.1) {
      const r = (Math.floor(Math.random() * 3) + 1) * 3.6 + gauss() * 0.12;
      const ang = Math.random() * TAU;
      a[i * 3] = r * Math.cos(ang);
      a[i * 3 + 1] = -12.4 + gauss() * 0.08;
      a[i * 3 + 2] = r * Math.sin(ang) * 0.5;
      continue;
    }
    let y: number, rad: number;
    if (Math.random() < 0.62) { // round base
      const u = Math.random() * 2 - 1; // sphere area is uniform in height
      y = CY + R * u * (u > 0 ? 0.999 : 1);
      rad = Math.sqrt(Math.max(R * R - (y - CY) ** 2, 0));
    } else { // tapered neck
      const t = Math.random();
      y = CY + t * (TOP - CY);
      rad = R * Math.pow((TOP - y) / (TOP - CY), 1.6);
    }
    const inner = Math.random() < 0.7 ? 1 : Math.sqrt(Math.random());
    const ang = Math.random() * TAU;
    a[i * 3] = rad * inner * Math.cos(ang) + gauss() * 0.06;
    a[i * 3 + 1] = y;
    a[i * 3 + 2] = rad * inner * Math.sin(ang) + gauss() * 0.06;
  }
  return a;
}

// 4. a radiant bloom: petals on a golden spiral with rays reaching outwards
function bloom(n: number): Float32Array {
  const a = new Float32Array(n * 3);
  const GOLD = 2.399963;
  for (let i = 0; i < n; i++) {
    if (Math.random() < 0.12) {
      const ang = (Math.floor(Math.random() * 24) / 24) * TAU;
      const r = 12 + Math.random() * 7;
      a[i * 3] = r * Math.cos(ang) + gauss() * 0.08;
      a[i * 3 + 1] = r * Math.sin(ang) + gauss() * 0.08;
      a[i * 3 + 2] = gauss() * 0.3;
      continue;
    }
    const j = Math.random();
    const ang = j * 80 * GOLD;
    const base = Math.sqrt(j) * 11.5;
    const r = base * (1 + 0.32 * Math.cos(8 * ang) * Math.min(1, base / 7));
    const lift = 3.2 * (1 - base / 12) ** 1.4;
    a[i * 3] = r * Math.cos(ang) + gauss() * 0.1;
    a[i * 3 + 1] = r * Math.sin(ang) + gauss() * 0.1;
    a[i * 3 + 2] = lift + gauss() * 0.2;
  }
  return a;
}

const FOV = [52, 48, 46, 48, 50];
const SWAY = [0.5, 0.25, 0.28, 0.9, 0.22];
const WOB = [0.5, 0.1, 0.06, 0.12, 0.1];
const REF_DESK = 41, REF_PHONE = 28;

const VERT = /* glsl */ `
attribute vec3 aPosB;
attribute vec4 aRand;
uniform float uMix, uTime, uSize, uWobA, uWobB, uSway, uScanY, uFaceW, uWaveW, uPx;
varying float vGrad, vTw, vCore, vScan, vWave;

vec2 rot(vec2 p, float a){ float c=cos(a), s=sin(a); return vec2(c*p.x-s*p.y, s*p.x+c*p.y); }

void main(){
  float S = 0.55;
  float k = clamp((uMix * (1.0 + S) - aRand.w * S), 0.0, 1.0);
  k = k * k * (3.0 - 2.0 * k);
  vec3 p = mix(position, aPosB, k);
  float wob = mix(uWobA, uWobB, k);
  p += wob * vec3(
    sin(p.y * 0.35 + uTime * 0.55 + aRand.y * 6.2832),
    sin(p.z * 0.30 + uTime * 0.45 + aRand.z * 6.2832),
    sin(p.x * 0.32 + uTime * 0.65 + aRand.y * 3.1416)
  );
  p.xz = rot(p.xz, sin(uTime * 0.35) * uSway);

  float rad = length(p.xy);
  vWave = uWaveW * pow(0.5 + 0.5 * sin(rad * 0.55 - uTime * 1.8), 6.0);
  float d = (p.y - uScanY) * 0.55;
  vScan = uFaceW * exp(-d * d);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = uSize * aRand.x * (uPx / -mv.z) * (1.0 + vScan * 0.7 + vWave * 0.5);
  vGrad = clamp(0.5 + p.y * 0.04 + p.x * 0.012 + (aRand.z - 0.5) * 0.3, 0.0, 1.0);
  vTw = 0.72 + 0.28 * sin(uTime * (1.2 + aRand.z * 2.2) + aRand.y * 6.2832);
  vCore = aRand.z;
  gl_Position = projectionMatrix * mv;
}
`;

const FRAG = /* glsl */ `
precision mediump float;
uniform vec3 uBrand, uPale;
uniform float uBright;
varying float vGrad, vTw, vCore, vScan, vWave;

void main(){
  float d = length(gl_PointCoord - 0.5);
  if (d > 0.5) discard;
  float a = smoothstep(0.5, 0.04, d);
  vec3 col = mix(uBrand, uPale, vGrad);
  col += vec3(0.7, 0.8, 1.0) * pow(max(1.0 - d * 2.0, 0.0), 4.0) * (0.1 + 0.2 * vCore);
  col += uPale * (vScan * 0.9 + vWave * 0.6);
  gl_FragColor = vec4(col * uBright * vTw, a * 0.8);
}
`;

export function createNova(o: NovaOptions): NovaEngine {
  const { canvas, count: N, phone } = o;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
  const dpr = Math.min(window.devicePixelRatio || 1, o.maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);

  const attrs = [dust(N), ring(N), face(N), drop(N), bloom(N)].map((f) => new THREE.BufferAttribute(f, 3));
  const rand = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    rand[i * 4] = 0.35 + Math.pow(Math.random(), 2.6) * 1.5;
    rand[i * 4 + 1] = Math.random();
    rand[i * 4 + 2] = Math.random();
    rand[i * 4 + 3] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", attrs[0]);
  geo.setAttribute("aPosB", attrs[1]);
  geo.setAttribute("aRand", new THREE.BufferAttribute(rand, 4));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 100);

  const uniforms = {
    uMix: { value: 0 }, uTime: { value: 4 }, uSize: { value: phone ? 0.6 : 0.42 }, uPx: { value: 280 },
    uWobA: { value: WOB[0] }, uWobB: { value: WOB[1] }, uSway: { value: SWAY[0] },
    uScanY: { value: 0 }, uFaceW: { value: 0 }, uWaveW: { value: 0 },
    uBrand: { value: new THREE.Color(o.colors.brand) },
    uPale: { value: new THREE.Color(o.colors.pale) },
    uBright: { value: phone ? 0.85 : 0.72 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  scene.add(new THREE.Points(geo, mat));

  let target = 0, prog = 0, seg = -1, running = false, raf = 0;
  let lastT = performance.now();
  const tick = () => { const n = performance.now(); const d = (n - lastT) / 1000; lastT = n; return d; };
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const applySeg = (s: number) => {
    seg = s;
    geo.setAttribute("position", attrs[s]);
    geo.setAttribute("aPosB", attrs[Math.min(s + 1, LAST)]);
  };
  applySeg(0);

  const resize = () => {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    uniforms.uPx.value = 280 * dpr * Math.min(1.3, Math.max(0.6, h / 800)) * (phone ? 1.15 : 1);
    // desktop: shapes sit right of the words; phone: shapes sit in the upper part, words below
    if (phone || w / h < 0.9) camera.setViewOffset(w, h, 0, h * 0.07, w, h);
    else camera.setViewOffset(w, h, -w * 0.16, 0, w, h);
    camera.updateProjectionMatrix();
  };

  const draw = (dt: number) => {
    uniforms.uTime.value += dt;
    prog += (target - prog) * (o.reduced ? 1 : Math.min(1, dt * 6));
    const s = Math.min(Math.floor(prog), LAST - 1);
    const t = prog - s;
    if (s !== seg) applySeg(s);
    uniforms.uMix.value = t;
    uniforms.uWobA.value = WOB[s]; uniforms.uWobB.value = WOB[s + 1];
    uniforms.uSway.value = lerp(SWAY[s], SWAY[s + 1], t);
    uniforms.uFaceW.value = Math.max(0, 1 - Math.abs(prog - 2) * 1.6);
    uniforms.uScanY.value = Math.sin(uniforms.uTime.value * 1.1) * FRY * 0.95;
    uniforms.uWaveW.value = Math.max(Math.max(0, 1 - Math.abs(prog - 1) * 1.6), Math.max(0, 1 - Math.abs(prog - 4) * 1.6));
    const e = t * t * (3 - 2 * t);
    const fov = lerp(FOV[s], FOV[s + 1], e);
    const half = Math.tan((fov * Math.PI) / 360);
    const z = Math.max(phone ? REF_PHONE : REF_DESK, (phone ? 14 : 17) / (half * camera.aspect));
    camera.fov = fov;
    camera.position.set(0, 0, z);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  const loop = () => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    draw(Math.min(tick(), 0.05));
  };
  const setActive = (on: boolean) => {
    if (o.reduced) return;
    if (on && !running) { running = true; tick(); loop(); }
    else if (!on && running) { running = false; cancelAnimationFrame(raf); }
  };

  resize();
  draw(0);

  return {
    setProgress(p) {
      target = Math.min(LAST, Math.max(0, p));
      if (o.reduced) draw(0);
    },
    resize() { resize(); if (o.reduced) draw(0); },
    setActive,
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      geo.dispose(); mat.dispose(); renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
