/**
 * The descent into the skin: a self-contained WebGL scene (three.js), all procedural, no files fetched.
 *
 * Adapted from the "Fathom" ocean-descent template (smartduke.studio); see LICENSES.md. What changed: it lives inside one
 * section (progress comes from the section, not the page), the sea is skin depth, jellyfish became luminous cells,
 * bioluminescence became scan points with a scan plane, and the hydrothermal vent became a white-blue bloom and a serum drop.
 *
 * Staging (p = 0..1 through the section): 0-.25 surface, .25-.5 epidermis, .5-.75 beneath, .75-1 routine.
 */
import * as THREE from "three";
import { DESCENT_COLORS } from "@/config/descent";

export type DescentOptions = {
  /** smaller particle counts, light post, lower pixel ratio */
  phone: boolean;
  /** element that receives pointer movement (a light parallax); optional */
  host?: HTMLElement | null;
};

export type Descent = {
  setProgress(p: number, snap?: boolean): void;
  /** run only while the section is on screen and the tab is visible */
  setActive(on: boolean): void;
  destroy(): void;
};

/* ---------- gradient helpers ---------- */
const GRAD = (stops: [number, string][]) => {
  const cols = stops.map(([p, c]) => ({ p, c: new THREE.Color(c) }));
  const out = new THREE.Color();
  return (p: number) => {
    if (p <= cols[0].p) return out.copy(cols[0].c);
    for (let i = 0; i < cols.length - 1; i++) {
      if (p < cols[i + 1].p) {
        const f = (p - cols[i].p) / (cols[i + 1].p - cols[i].p);
        return out.copy(cols[i].c).lerp(cols[i + 1].c, f);
      }
    }
    return out.copy(cols[cols.length - 1].c);
  };
};
const numG = (stops: [number, number][]) => (p: number) => {
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (p < stops[i + 1][0]) {
      const f = (p - stops[i][0]) / (stops[i + 1][0] - stops[i][0]);
      return stops[i][1] + (stops[i + 1][1] - stops[i][1]) * f;
    }
  }
  return stops[stops.length - 1][1];
};

const waterG = GRAD([
  [0, "#3f88ff"],
  [0.1, "#1f6bf5"],
  [0.22, "#0a45d0"],
  [0.38, "#0a2f84"],
  [0.55, "#04184a"],
  [0.72, "#020c22"],
  [0.86, "#03112e"],
  [1, "#08235a"],
]);
const fogNearG = numG([[0, 34], [0.5, 26], [1, 14]]);
const fogFarG = numG([[0, 240], [0.4, 190], [0.7, 150], [1, 120]]);
const sunIntG = numG([[0, 1.7], [0.25, 0.8], [0.5, 0.22], [0.7, 0.06], [1, 0.04]]);
const hemiIntG = numG([[0, 0.8], [0.3, 0.4], [0.6, 0.12], [1, 0.1]]);
const surfaceFadeG = numG([[0, 1], [0.18, 0.55], [0.32, 0]]);
const raysFadeG = numG([[0, 0.85], [0.2, 0.4], [0.34, 0]]);
const cellsG = numG([[0.04, 0], [0.2, 1], [0.5, 1], [0.66, 0.25], [0.8, 0.12]]);
const scanG = numG([[0.42, 0], [0.54, 1], [0.8, 1], [0.92, 0.55]]);
const beamG = numG([[0.46, 0], [0.56, 1], [0.78, 1], [0.86, 0]]);
const lampG = numG([[0.4, 0], [0.55, 1], [1, 1.1]]);
const bloomG = numG([[0.66, 0], [0.8, 1], [1, 1]]);
const lookG = numG([[0, -16], [0.18, -8], [0.3, 4], [0.42, 9], [0.7, 9], [0.88, -2], [1, -2]]);

const FLOOR_Y = -380;
const CAM_TOP = 2;
const CAM_BOT = FLOOR_Y + 14;
const LAND = 0.9; // camera reaches the bottom here and holds
const BLOOM_Z = -10;

const hash2 = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const smooth = (t: number) => t * t * (3 - 2 * t);
const noise2 = (x: number, z: number) => {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = smooth(x - ix);
  const fz = smooth(z - iz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
};

const glowTexture = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.3, "rgba(255,255,255,0.45)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};
const ringTexture = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 34, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,0)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.7, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
};

/* ---------- shaders ---------- */
const NOISE_GLSL = `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  float a=h21(i), b=h21(i+vec2(1.,0.)), c=h21(i+vec2(0.,1.)), d=h21(i+vec2(1.,1.));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y);
}
`;
const PLANE_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

// the lit surface of the skin, seen from below: a caustic web
const SURFACE_FRAG = `
uniform float uTime; uniform float uFade; varying vec2 vUv;
${NOISE_GLSL}
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<4;i++){ v+=a*n2(p); p*=2.1; a*=.5; } return v; }
void main(){
  vec2 p = vUv * 26.0;
  float c1 = fbm(p + vec2(uTime*0.20, uTime*0.13));
  float c2 = fbm(p*1.7 - vec2(uTime*0.16, uTime*0.09));
  float web = pow(1.0 - abs(c1 - c2), 7.0);
  float swell = 0.6 + 0.4 * fbm(p*0.25 + uTime*0.05);
  vec2 d = vUv - 0.5;
  float horizon = 1.0 - smoothstep(0.18, 0.5, length(d));
  vec3 deep = vec3(0.08, 0.26, 0.7);
  vec3 bright = vec3(0.82, 0.9, 1.0);
  vec3 col = mix(deep, bright, web) * swell;
  float a = (0.18 + web * 0.62) * horizon * uFade;
  gl_FragColor = vec4(col * 1.15, a);
}`;

// light shafts
const RAY_FRAG = `
uniform float uTime; uniform float uFade; varying vec2 vUv;
${NOISE_GLSL}
void main(){
  float beams = n2(vec2(vUv.x*22.0 + uTime*0.10, 0.5));
  beams = smoothstep(0.42, 0.95, beams);
  float fallY = pow(vUv.y, 2.2);
  float edge = pow(1.0 - abs(vUv.x - 0.5) * 2.0, 0.8);
  gl_FragColor = vec4(vec3(0.72, 0.84, 1.0), beams * fallY * edge * 0.5 * uFade);
}`;

// a living cell: translucent membrane with a bright rim (instanced, per-cell tint)
const CELL_VERT = `
attribute vec3 aTint;
varying vec3 vNormal; varying vec3 vView; varying vec3 vTint;
void main(){
  vTint = aTint;
  mat4 m = modelViewMatrix;
  vec3 n = normal;
  vec4 pos = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    m = modelViewMatrix * instanceMatrix;
    n = mat3(instanceMatrix) * normal;
  #endif
  vNormal = normalMatrix * n;
  vec4 mv = m * pos;
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}`;
const CELL_FRAG = `
uniform float uFade;
varying vec3 vNormal; varying vec3 vView; varying vec3 vTint;
void main(){
  float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
  vec3 col = vTint * (0.16 + fres * 1.35);
  gl_FragColor = vec4(col, (0.12 + fres * 0.5) * uFade);
}`;

// scan points the AI finds: pulse, and swell as you pass them
const SCAN_VERT = `
attribute float aPhase; uniform float uTime; uniform float uCamY; uniform float uMaster; uniform float uScale;
varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float pulse = 0.35 + 0.65 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase));
  float near = 1.0 - clamp(abs(position.y - uCamY) / 70.0, 0.0, 1.0);
  vA = pulse * near * uMaster;
  gl_PointSize = (2.0 + 13.0 * near * pulse) * (120.0 / -mv.z) * uScale;
  gl_Position = projectionMatrix * mv;
}`;
const SCAN_FRAG = `
uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
void main(){ vec4 tex = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(uColor, tex.a * vA); }`;

// the scan plane: a soft grid disc that sweeps through the skin
const BEAM_FRAG = `
uniform float uFade; uniform float uTime; varying vec2 vUv;
void main(){
  vec2 q = (vUv - 0.5) * 120.0;
  float r = length(q);
  vec2 g = abs(fract(q / 8.0) - 0.5);
  float grid = smoothstep(0.482, 0.5, max(g.x, g.y));
  float disc = exp(-r * 0.075);
  float rim = smoothstep(44.0, 36.0, r) * (1.0 - smoothstep(30.0, 36.0, r)) * 0.0;
  float a = (0.04 + grid * 0.16) * disc * uFade + rim;
  gl_FragColor = vec4(vec3(0.62, 0.78, 1.0), a);
}`;

// serum drop: glassy fresnel
const DROP_FRAG = `
uniform float uFade; varying vec3 vNormal; varying vec3 vView;
void main(){
  float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 1.8);
  vec3 col = mix(vec3(0.55, 0.72, 1.0), vec3(1.0), fres) * (0.55 + fres * 1.2);
  gl_FragColor = vec4(col, (0.3 + fres * 0.6) * uFade);
}`;
const DROP_VERT = `
varying vec3 vNormal; varying vec3 vView;
void main(){ vNormal = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = -mv.xyz; gl_Position = projectionMatrix * mv; }`;

// ripple on the floor after the drop lands
const RIPPLE_FRAG = `
uniform float uAge; uniform float uFade; varying vec2 vUv;
void main(){
  float r = length(vUv - 0.5) * 2.0;
  float front = uAge * 0.9;
  float ring = exp(-pow((r - front) * 14.0, 2.0));
  float a = ring * (1.0 - uAge) * 0.9 * uFade;
  gl_FragColor = vec4(vec3(0.8, 0.9, 1.0), a);
}`;

type PostLib = typeof import("postprocessing");

export async function createDescent(mount: HTMLElement, options: DescentOptions): Promise<Descent> {
  const phone = options.phone;
  const C = DESCENT_COLORS;

  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    stencil: false,
    powerPreference: "high-performance",
  });
  const maxDpr = phone ? 1.25 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.toneMapping = THREE.NoToneMapping; // keeps the brand blues true (no filmic desaturation)
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%";
  mount.appendChild(canvas);

  const sizeOf = () => ({ w: Math.max(1, mount.clientWidth), h: Math.max(1, mount.clientHeight) });
  let { w, h } = sizeOf();
  renderer.setSize(w, h, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(C.surface);
  scene.fog = new THREE.Fog(C.surface, 34, 240);
  const camera = new THREE.PerspectiveCamera(phone ? 66 : 58, w / h, 0.1, 900);

  const glow = glowTexture();
  const ring = ringTexture();

  /* ---------- lights ---------- */
  const sun = new THREE.DirectionalLight("#dbe8ff", 1.7);
  sun.position.set(30, 120, -40);
  scene.add(sun);
  const hemi = new THREE.HemisphereLight("#b5ceff", "#04163f", 0.8);
  scene.add(hemi);
  const lamp = new THREE.SpotLight("#d8e6ff", 0, 130, 0.6, 0.5, 1.2);
  scene.add(lamp);
  scene.add(lamp.target);

  /* ---------- 01 the surface: caustic skin-light, sun, shafts ---------- */
  const surfaceMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    vertexShader: PLANE_VERT,
    fragmentShader: SURFACE_FRAG,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), surfaceMat);
  surface.rotation.x = Math.PI / 2;
  surface.position.y = 7;
  scene.add(surface);

  const sunDisc = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glow, color: "#eef4ff", transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    })
  );
  sunDisc.scale.setScalar(90);
  sunDisc.position.set(110, 60, -150);
  scene.add(sunDisc);

  const rayGroup = new THREE.Group();
  const rayMats: THREE.ShaderMaterial[] = [];
  const rayGeo = new THREE.PlaneGeometry(150, 240);
  const RAYS = phone ? 3 : 5;
  for (let i = 0; i < RAYS; i++) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, fog: false,
      uniforms: { uTime: { value: i * 7 }, uFade: { value: 1 } },
      vertexShader: PLANE_VERT, fragmentShader: RAY_FRAG,
    });
    const m = new THREE.Mesh(rayGeo, mat);
    m.position.set(Math.sin(i * 1.26) * 55, -95, Math.cos(i * 1.26) * 55 - 25);
    m.rotation.y = i * 1.26 + 0.5;
    rayGroup.add(m);
    rayMats.push(mat);
  }
  scene.add(rayGroup);

  /* ---------- drifting dust: always around the camera ---------- */
  const SNOW_N = phone ? 700 : 1500;
  const snowPos = new Float32Array(SNOW_N * 3);
  for (let i = 0; i < SNOW_N; i++) {
    snowPos[i * 3] = (Math.random() - 0.5) * 130;
    snowPos[i * 3 + 1] = (Math.random() - 0.5) * 170;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 130;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({
    map: glow, color: "#cfe0ff", size: 0.5, transparent: true, opacity: 0.4,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const snow = new THREE.Points(snowGeo, snowMat);
  scene.add(snow);

  /* ---------- 02 the epidermis: luminous cells ---------- */
  const CELL_N = phone ? 14 : 28;
  const CELL_TINTS = [C.pale, "#6ea8ff", C.brand, "#ffffff"].map((c) => new THREE.Color(c));
  const cellGeo = new THREE.SphereGeometry(1, phone ? 18 : 26, phone ? 12 : 18);
  const tint = new Float32Array(CELL_N * 3);
  const cellBase: THREE.Vector3[] = [];
  const cellPh = new Float32Array(CELL_N);
  const cellS = new Float32Array(CELL_N);
  for (let i = 0; i < CELL_N; i++) {
    const c = CELL_TINTS[i % CELL_TINTS.length];
    tint[i * 3] = c.r; tint[i * 3 + 1] = c.g; tint[i * 3 + 2] = c.b;
    const ang = Math.random() * Math.PI * 2;
    const rad = 13 + Math.random() * 34;
    cellBase.push(new THREE.Vector3(Math.cos(ang) * rad, -70 - Math.random() * 190, Math.sin(ang) * rad + BLOOM_Z));
    cellPh[i] = Math.random() * Math.PI * 2;
    cellS[i] = 1.6 + Math.random() * 2.2;
  }
  cellGeo.setAttribute("aTint", new THREE.InstancedBufferAttribute(tint, 3));
  const cellMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uFade: { value: 0 } },
    vertexShader: CELL_VERT, fragmentShader: CELL_FRAG,
  });
  const cells = new THREE.InstancedMesh(cellGeo, cellMat, CELL_N);
  cells.frustumCulled = false;
  scene.add(cells);
  // nuclei: a bright point inside each cell
  const nucPos = new Float32Array(CELL_N * 3);
  const nucGeo = new THREE.BufferGeometry();
  nucGeo.setAttribute("position", new THREE.BufferAttribute(nucPos, 3));
  const nucMat = new THREE.PointsMaterial({
    map: glow, color: "#ffffff", size: 1.6, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  scene.add(new THREE.Points(nucGeo, nucMat));
  const dummy = new THREE.Object3D();
  const updateCells = (t: number) => {
    for (let i = 0; i < CELL_N; i++) {
      const b = cellBase[i];
      const ph = cellPh[i];
      const pulse = 1 + Math.sin(t * 0.9 + ph) * 0.06;
      const x = b.x + Math.sin(t * 0.22 + ph * 2) * 4;
      const y = b.y + Math.sin(t * 0.35 + ph) * 4;
      const z = b.z + Math.cos(t * 0.2 + ph) * 3;
      dummy.position.set(x, y, z);
      dummy.rotation.set(t * 0.05 + ph, t * 0.07, 0);
      dummy.scale.set(cellS[i] * pulse, cellS[i] * (2 - pulse) * 0.92, cellS[i] * pulse);
      dummy.updateMatrix();
      cells.setMatrixAt(i, dummy.matrix);
      nucPos[i * 3] = x; nucPos[i * 3 + 1] = y; nucPos[i * 3 + 2] = z;
    }
    cells.instanceMatrix.needsUpdate = true;
    nucGeo.attributes.position.needsUpdate = true;
  };
  updateCells(0);

  /* ---------- 03 beneath: scan points, concerns, scan plane ---------- */
  const SCAN_N = phone ? 450 : 1100;
  const scanPos = new Float32Array(SCAN_N * 3);
  const scanPh = new Float32Array(SCAN_N);
  for (let i = 0; i < SCAN_N; i++) {
    scanPos[i * 3] = (Math.random() - 0.5) * 150;
    scanPos[i * 3 + 1] = -180 - Math.random() * 195;
    scanPos[i * 3 + 2] = (Math.random() - 0.5) * 150 + BLOOM_Z;
    scanPh[i] = Math.random() * Math.PI * 2;
  }
  const scanGeo = new THREE.BufferGeometry();
  scanGeo.setAttribute("position", new THREE.BufferAttribute(scanPos, 3));
  scanGeo.setAttribute("aPhase", new THREE.BufferAttribute(scanPh, 1));
  const scanMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: {
      uTime: { value: 0 }, uCamY: { value: 0 }, uMaster: { value: 0 },
      uMap: { value: glow }, uColor: { value: new THREE.Color("#7aa9ff") },
      uScale: { value: phone ? 0.8 : 1 },
    },
    vertexShader: SCAN_VERT, fragmentShader: SCAN_FRAG,
  });
  scene.add(new THREE.Points(scanGeo, scanMat));

  // the concerns the AI finds: markers that ignite when the scan plane passes
  const MARK_N = phone ? 12 : 20;
  type Mark = { halo: THREE.Sprite; ring: THREE.Sprite; y: number; lit: number; seen: boolean; ph: number };
  const marks: Mark[] = [];
  const pAtY = (y: number) => (LAND * (CAM_TOP - y)) / (CAM_TOP - CAM_BOT);
  for (let i = 0; i < MARK_N; i++) {
    const y = -210 - (i / (MARK_N - 1)) * 130 + (Math.random() - 0.5) * 8;
    const a = pAtY(y) * Math.PI * 1.6 + Math.PI + (Math.random() - 0.5) * 1.5;
    const r = 12 + Math.random() * 20;
    const x = Math.sin(a) * r;
    const z = Math.cos(a) * r + BLOOM_Z;
    const col = i % 3 === 0 ? C.white : i % 3 === 1 ? C.pale : "#6ea8ff";
    const halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glow, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    );
    halo.position.set(x, y, z);
    halo.scale.setScalar(6);
    const rg = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: ring, color: col, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })
    );
    rg.position.set(x, y, z);
    rg.scale.setScalar(8);
    scene.add(halo, rg);
    marks.push({ halo, ring: rg, y, lit: 0, seen: false, ph: Math.random() * 6 });
  }

  const beamMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uFade: { value: 0 }, uTime: { value: 0 } },
    vertexShader: PLANE_VERT, fragmentShader: BEAM_FRAG,
  });
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), beamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, -200, BLOOM_Z);
  scene.add(beam);

  /* ---------- 04 your routine: the floor, a white-blue bloom, a serum drop ---------- */
  let floorGeo: THREE.BufferGeometry = new THREE.PlaneGeometry(520, 520, phone ? 50 : 80, phone ? 50 : 80);
  floorGeo.rotateX(-Math.PI / 2);
  {
    const pos = floorGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const d = Math.sqrt(x * x + (z - BLOOM_Z) * (z - BLOOM_Z));
      const flat = smooth(Math.min(1, Math.max(0, (d - 8) / 30)));
      pos.setY(i, FLOOR_Y + (noise2(x * 0.03, z * 0.03) * 7 + noise2(x * 0.1, z * 0.1) * 2) * flat);
    }
  }
  floorGeo = floorGeo.toNonIndexed();
  {
    const pos = floorGeo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const dark = new THREE.Color("#07142e");
    const mid = new THREE.Color("#0d2150");
    const col = new THREE.Color();
    for (let f = 0; f < pos.count / 3; f++) {
      col.copy(dark).lerp(mid, hash2(f, 7) * 0.8);
      for (let v = 0; v < 3; v++) {
        colors[(f * 3 + v) * 3] = col.r;
        colors[(f * 3 + v) * 3 + 1] = col.g;
        colors[(f * 3 + v) * 3 + 2] = col.b;
      }
    }
    floorGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    floorGeo.computeVertexNormals();
  }
  const floorMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  scene.add(new THREE.Mesh(floorGeo, floorMat));

  const bloomLight = new THREE.PointLight("#cfe0ff", 0, 110, 1.5);
  bloomLight.position.set(0, FLOOR_Y + 12, BLOOM_Z);
  scene.add(bloomLight);
  const bloomGlow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glow, color: "#6fa5ff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  bloomGlow.scale.setScalar(26);
  bloomGlow.position.set(0, FLOOR_Y + 12, BLOOM_Z);
  scene.add(bloomGlow);
  const bloomCore = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glow, color: "#ffffff", transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  bloomCore.scale.setScalar(8);
  bloomCore.position.set(0, FLOOR_Y + 11, BLOOM_Z);
  scene.add(bloomCore);

  // serum drop (teardrop, lathe)
  const dropPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const v = i / 24; // 0 bottom -> 1 tip
    const rr = Math.sin(Math.PI * Math.pow(v, 0.75)) * (1 - v * 0.35) * 1.0;
    dropPts.push(new THREE.Vector2(Math.max(0.001, rr), v * 2.4 - 1));
  }
  const dropGeo = new THREE.LatheGeometry(dropPts, phone ? 20 : 32);
  const dropMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uFade: { value: 0 } },
    vertexShader: DROP_VERT, fragmentShader: DROP_FRAG,
  });
  const drop = new THREE.Mesh(dropGeo, dropMat);
  drop.scale.setScalar(1.2);
  scene.add(drop);

  const rippleMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending, fog: false,
    uniforms: { uAge: { value: 0 }, uFade: { value: 0 } },
    vertexShader: PLANE_VERT, fragmentShader: RIPPLE_FRAG,
  });
  const ripple = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), rippleMat);
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.set(0, FLOOR_Y + 4.5, BLOOM_Z);
  scene.add(ripple);

  // light motes rising from the bloom
  const MOTE_N = phone ? 110 : 240;
  const motePos = new Float32Array(MOTE_N * 3);
  const moteLife = new Float32Array(MOTE_N);
  const moteSp = new Float32Array(MOTE_N);
  for (let i = 0; i < MOTE_N; i++) {
    moteLife[i] = Math.random();
    moteSp[i] = 0.05 + Math.random() * 0.1;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({
    map: glow, color: "#a9c8ff", size: 0.7, transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  scene.add(new THREE.Points(moteGeo, moteMat));
  const updateMotes = (dt: number, t: number) => {
    for (let i = 0; i < MOTE_N; i++) {
      moteLife[i] += moteSp[i] * dt * 6;
      if (moteLife[i] > 1) moteLife[i] -= 1;
      const l = moteLife[i];
      const wob = Math.sin(t * 1.4 + i) * (1 + l * 4);
      motePos[i * 3] = wob * 0.6 + Math.sin(i * 37.7) * 3 * l;
      motePos[i * 3 + 1] = FLOOR_Y + 3 + l * 55;
      motePos[i * 3 + 2] = BLOOM_Z + Math.cos(i * 21.3) * 3 * l + Math.cos(t + i) * l * 2;
    }
    moteGeo.attributes.position.needsUpdate = true;
  };
  updateMotes(0.016, 0);

  /* ---------- post (lazy): light bloom, a bit more on desktop ---------- */
  let composer: InstanceType<PostLib["EffectComposer"]> | null = null;
  let destroyed = false;
  try {
    const PP = await import("postprocessing");
    if (!destroyed) {
      composer = new PP.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
      composer.addPass(new PP.RenderPass(scene, camera));
      const bloom = new PP.BloomEffect({
        intensity: phone ? 0.6 : 0.75,
        luminanceThreshold: 0.45,
        luminanceSmoothing: 0.25,
        radius: 0.6,
        mipmapBlur: true,
      });
      if (phone) {
        composer.addPass(new PP.EffectPass(camera, bloom));
      } else {
        const noise = new PP.NoiseEffect({ blendFunction: PP.BlendFunction.COLOR_DODGE, premultiply: true });
        noise.blendMode.opacity.value = 0.04;
        composer.addPass(
          new PP.EffectPass(camera, new PP.SMAAEffect(), bloom, new PP.VignetteEffect({ offset: 0.26, darkness: 0.5 }), noise)
        );
      }
      composer.setSize(w, h, false);
    }
  } catch {
    composer = null; // plain render still looks right, only the glow is softer
  }

  /* ---------- state ---------- */
  const mouse = { x: 0, y: 0 };
  const host = options.host ?? mount;
  const fine = typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
  const onMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
    mouse.y = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
  };
  if (fine) host.addEventListener("pointermove", onMove, { passive: true });

  const resize = () => {
    const s = sizeOf();
    if (s.w === w && s.h === h) return;
    w = s.w; h = s.h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer?.setSize(w, h, false);
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
  ro?.observe(mount);

  let target = 0;
  let prog = 0;
  let t = 0;
  let raf = 0;
  let running = false;
  let active = false;
  let last = 0;
  let lost = false;
  let tx = 0, ty = 0, tz = 0;

  const onLost = (e: Event) => { e.preventDefault(); lost = true; stop(); };
  canvas.addEventListener("webglcontextlost", onLost);

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const rawDt = Math.min(1, Math.max(0, (now - last) / 1000));
    last = now;
    const dt = Math.min(rawDt, 0.05);
    t += dt;
    prog += (target - prog) * (1 - Math.exp(-rawDt * 4));
    const p = prog;

    const camY = CAM_TOP + (CAM_BOT - CAM_TOP) * Math.min(1, p / LAND);
    const helixA = p * Math.PI * 1.6;
    const sway = phone ? 0.5 : 1;
    camera.position.set(
      Math.sin(helixA) * 9 + mouse.x * 2 + Math.sin(t * 0.4) * 0.7 * sway,
      camY + Math.sin(t * 0.7) * 0.5,
      Math.cos(helixA) * 9 + BLOOM_Z + Math.cos(t * 0.33) * 0.7 * sway
    );
    const fk = smooth(Math.min(1, Math.max(0, (p - 0.72) / 0.18)));
    tx = Math.sin(helixA + 0.5) * 4 - mouse.x * 3;
    ty = camY - lookG(p) + mouse.y * -2.5;
    tz = Math.cos(helixA + 0.5) * 4 + BLOOM_Z;
    if (fk > 0) {
      // settle on the bloom, set to the right of centre on desktop (the words sit left) and high on a phone (words sit below)
      const fx = -camera.position.x, fz = BLOOM_Z - camera.position.z;
      const fl = Math.hypot(fx, fz) || 1;
      const side = phone ? 0 : 3.5;
      const bx = 0 + (fz / fl) * side;
      const bz = BLOOM_Z - (fx / fl) * side;
      const by = FLOOR_Y + 11 - (phone ? 6 : 0);
      tx += (bx - tx) * fk; ty += (by - ty) * fk; tz += (bz - tz) * fk;
    }
    camera.lookAt(tx, ty, tz);

    const water = waterG(p);
    (scene.background as THREE.Color).copy(water);
    const fog = scene.fog as THREE.Fog;
    fog.color.copy(water);
    fog.near = fogNearG(p);
    fog.far = fogFarG(p);
    sun.intensity = sunIntG(p);
    hemi.intensity = hemiIntG(p);

    // 01
    surfaceMat.uniforms.uTime.value = t;
    surfaceMat.uniforms.uFade.value = surfaceFadeG(p);
    sunDisc.material.opacity = 0.9 * surfaceFadeG(p);
    const rf = raysFadeG(p);
    for (const m of rayMats) { m.uniforms.uTime.value = t; m.uniforms.uFade.value = rf; }
    rayGroup.rotation.y = t * 0.02;
    snow.position.set(camera.position.x * 0.6, camY, camera.position.z * 0.6);
    snow.rotation.y = t * 0.008;

    // 02
    const cf = cellsG(p);
    cells.visible = nucMat.visible = cf > 0.01;
    if (cells.visible) {
      cellMat.uniforms.uFade.value = cf;
      nucMat.opacity = 0.7 * cf;
      updateCells(t);
    }

    // 03
    const sm = scanG(p);
    scanMat.uniforms.uTime.value = t;
    scanMat.uniforms.uCamY.value = camY;
    scanMat.uniforms.uMaster.value = sm;
    const bf = beamG(p);
    beam.visible = bf > 0.01;
    const beamY = camY - 12 + Math.sin(t * 0.7) * 15;
    if (beam.visible) {
      beam.position.y = beamY;
      beamMat.uniforms.uFade.value = bf;
      beamMat.uniforms.uTime.value = t;
    }
    for (const m of marks) {
      if (sm < 0.02) { m.halo.visible = m.ring.visible = false; continue; }
      m.halo.visible = m.ring.visible = true;
      if (camY < m.y + 30) m.seen = true; // the scan has reached it
      const flash = bf > 0.3 && Math.abs(beamY - m.y) < 7;
      const goal = flash ? 1 : m.seen ? 0.45 : 0;
      m.lit += (goal - m.lit) * (1 - Math.exp(-rawDt * (flash ? 6 : 1.2)));
      const near = 1 - Math.min(1, Math.abs(camY - m.y) / 110);
      const k = m.lit * near * sm;
      const pulse = 0.75 + 0.25 * Math.sin(t * 2 + m.ph);
      (m.halo.material as THREE.SpriteMaterial).opacity = Math.min(1, k * 0.95 * pulse);
      (m.ring.material as THREE.SpriteMaterial).opacity = Math.min(1, k * 1.3);
      m.ring.scale.setScalar(7 + m.lit * 4 + Math.sin(t * 1.6 + m.ph) * 0.8);
    }
    lamp.intensity = lampG(p) * 60;
    lamp.position.copy(camera.position);
    lamp.target.position.set(
      camera.position.x + Math.sin(helixA + 0.5) * 10,
      camY - 18,
      camera.position.z + Math.cos(helixA + 0.5) * 10
    );

    // 04
    const bl = bloomG(p);
    const breath = Math.sin(t * 1.6);
    bloomLight.intensity = bl * (30 + breath * 6);
    bloomGlow.material.opacity = bl * (0.42 + breath * 0.08);
    bloomCore.material.opacity = bl * (0.5 + breath * 0.1);
    moteMat.opacity = bl * 0.7;
    if (bl > 0.01) updateMotes(dt, t);
    drop.visible = ripple.visible = bl > 0.02;
    if (drop.visible) {
      const f = (t * 0.2) % 1;
      drop.position.set(0, FLOOR_Y + 17 - f * f * 9, BLOOM_Z);
      drop.scale.set(1.2 * (1 - f * 0.12), 1.2 * (1 + f * 0.1), 1.2 * (1 - f * 0.12));
      dropMat.uniforms.uFade.value = bl;
      rippleMat.uniforms.uAge.value = f;
      rippleMat.uniforms.uFade.value = bl;
    }

    if (composer) composer.render(dt);
    else renderer.render(scene, camera);
  };

  function start() {
    if (running || destroyed || lost) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }
  const sync = () => { if (active && !document.hidden) start(); else stop(); };
  const onVis = () => sync();
  document.addEventListener("visibilitychange", onVis);

  return {
    setProgress(p, snap) {
      target = Math.min(1, Math.max(0, p));
      if (snap) prog = target;
    },
    setActive(on) { active = on; sync(); },
    destroy() {
      destroyed = true;
      stop();
      document.removeEventListener("visibilitychange", onVis);
      canvas.removeEventListener("webglcontextlost", onLost);
      if (fine) host.removeEventListener("pointermove", onMove);
      ro?.disconnect();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else mat?.dispose?.();
      });
      glow.dispose();
      ring.dispose();
      composer?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
