import * as THREE from "three";
import { AETHER_COLORS as C } from "@/config/aether";

/**
 * Aether, adapted for GLOW VAI. One calm low-poly city at golden-blue dusk, built from code (no files to download).
 * One curve, the Glow Ring light trail, runs from a small store over rooftops and a river to a doorstep. The camera
 * follows a glowing parcel along it as the page scrolls. Flat-shaded facets, GLOW VAI blues, a few warm windows.
 *
 * Cost control: instanced buildings (3 draw calls), no post-processing, pixel ratio capped by the caller, fewer
 * buildings and no stars on phones, and the loop only runs while the section is on screen and the tab is visible.
 */

export type AetherEngine = {
  setProgress: (p: number) => void;
  setActive: (on: boolean) => void;
  resize: () => void;
  destroy: () => void;
};

type Opts = { mount: HTMLElement; phone: boolean; onLost: () => void };

const hash2 = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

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

/** a tile of lit and dark windows; the top-left pixel stays black so roofs can point at it */
const windowTexture = () => {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 128, 128);
  const cols = 6;
  const rows = 6;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const h = hash2(k * 3.1, r * 7.7);
      if (h > 0.78) g.fillStyle = C.window;
      else if (h > 0.62) g.fillStyle = "#6f94dc";
      else continue;
      g.fillRect(6 + k * 20, 8 + r * 20, 9, 11);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

const TRAIL_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const TRAIL_FRAG = `
uniform float uTime; uniform float uHead; uniform float uWide;
uniform vec3 cBrand; uniform vec3 cPale;
varying vec2 vUv;
void main(){
  float s = vUv.x;
  float behind = uHead - s;
  float lit = step(0.0, behind) * exp(-behind * 3.2);
  float guide = (1.0 - step(0.0, behind)) * (0.28 + 0.22 * sin(s * 420.0 - uTime * 3.0));
  float pulse = 0.82 + 0.18 * sin(s * 150.0 - uTime * 4.0);
  vec3 col = mix(cBrand, cPale, lit * lit * 0.8) * (0.7 + 1.6 * lit) * pulse;
  float a = clamp(lit + guide * 0.55, 0.0, 1.0) * (1.0 - uWide * 0.78);
  gl_FragColor = vec4(col, a);
}`;
const RIVER_FRAG = `
uniform float uTime; varying vec2 vUv;
void main(){
  float bands = 0.5 + 0.5 * sin(vUv.x * 120.0 - uTime * 1.2 + sin(vUv.y * 9.0) * 2.0);
  float edge = pow(1.0 - abs(vUv.y - 0.5) * 2.0, 0.6);
  vec3 deep = vec3(0.02, 0.10, 0.27);
  vec3 lite = vec3(0.0, 0.34, 0.98);
  vec3 col = mix(deep, lite, bands * 0.38 * edge);
  col += vec3(0.7, 0.8, 1.0) * pow(bands, 12.0) * 0.18;
  gl_FragColor = vec4(col, 1.0);
}`;
const SKY_FRAG = `
uniform vec3 cTop; uniform vec3 cMid; uniform vec3 cBot; uniform vec3 cSun; uniform float uSun;
varying vec3 vP;
void main(){
  vec3 d = normalize(vP);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = h < 0.22 ? mix(cBot, cMid, h / 0.22) : mix(cMid, cTop, clamp((h - 0.22) / 0.55, 0.0, 1.0));
  float sun = pow(max(dot(d, normalize(vec3(-0.25, 0.06, -1.0))), 0.0), 18.0);
  col += cSun * sun * uSun;
  gl_FragColor = vec4(col, 1.0);
}`;

export function createAether({ mount, phone, onLost }: Opts): AetherEngine | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: !phone, stencil: false, powerPreference: "high-performance" });
  } catch {
    return null;
  }
  const maxDpr = phone ? 1.25 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const dom = renderer.domElement;
  dom.style.cssText = "display:block;width:100%;height:100%";
  mount.appendChild(dom);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(o: T) => (disposables.push(o), o);

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(C.deep, phone ? 30 : 45, phone ? 150 : 230);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(phone ? 62 : 52, 1, 0.1, 900);

  /* ---------- the Glow Ring trail: store, rooftops, river, doorstep ---------- */
  const path = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-0.5, 2.2, 5.5),
      new THREE.Vector3(-1, 6, -8),
      new THREE.Vector3(5, 9.5, -28),
      new THREE.Vector3(11, 10.5, -50),
      new THREE.Vector3(5, 10, -72),
      new THREE.Vector3(-5, 8.5, -98),
      new THREE.Vector3(-10, 6, -120),
      new THREE.Vector3(-4, 3.2, -140),
      new THREE.Vector3(0.6, 1.5, -152),
    ],
    false,
    "catmullrom",
    0.5
  );
  const N = 360;
  const samples: THREE.Vector3[] = [];
  for (let i = 0; i <= N; i++) samples.push(path.getPointAt(i / N));
  const distXZ = (x: number, z: number) => {
    let d2 = Infinity;
    for (let i = 0; i <= N; i += 3) {
      const s = samples[i];
      const d = (x - s.x) ** 2 + (z - s.z) ** 2;
      if (d < d2) d2 = d;
    }
    return Math.sqrt(d2);
  };

  /* ---------- sky ---------- */
  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        cTop: { value: new THREE.Color(C.sky) },
        cMid: { value: new THREE.Color("#07224a") },
        cBot: { value: new THREE.Color("#3f6fc4") },
        cSun: { value: new THREE.Color("#ffe6bf").multiplyScalar(0.7) },
        uSun: { value: 1 },
      },
      vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: SKY_FRAG,
    })
  );
  const skyGeo = track(new THREE.SphereGeometry(600, 20, 12));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  scene.add(sky);

  /* ---------- light ---------- */
  const key = new THREE.DirectionalLight("#cfe0ff", 1.3);
  key.position.set(-60, 40, 40);
  scene.add(key);
  scene.add(new THREE.HemisphereLight("#6f9bff", "#020a14", 0.9));

  /* ---------- ground and river ---------- */
  const groundGeo = track(new THREE.PlaneGeometry(520, 420));
  groundGeo.rotateX(-Math.PI / 2);
  const ground = new THREE.Mesh(groundGeo, track(new THREE.MeshStandardMaterial({ color: "#06162e", roughness: 1 })));
  ground.position.set(0, 0, -80);
  scene.add(ground);

  const RIVER_Z = -84;
  const RIVER_W = 15;
  const riverMat = track(new THREE.ShaderMaterial({ fog: false, uniforms: { uTime: { value: 0 } }, vertexShader: TRAIL_VERT, fragmentShader: RIVER_FRAG }));
  const riverGeo = track(new THREE.PlaneGeometry(520, RIVER_W));
  riverGeo.rotateX(-Math.PI / 2);
  const river = new THREE.Mesh(riverGeo, riverMat);
  river.position.set(0, 0.06, RIVER_Z);
  scene.add(river);
  // a small footbridge where the trail crosses
  const bridgeGeo = track(new THREE.BoxGeometry(5, 0.5, RIVER_W + 4));
  const bridgeMat = track(new THREE.MeshStandardMaterial({ color: "#1b3f7a", flatShading: true, roughness: 0.9 }));
  const bridge = new THREE.Mesh(bridgeGeo, bridgeMat);
  const bx = path.getPointAt(0.55).x;
  bridge.position.set(bx, 0.35, RIVER_Z);
  scene.add(bridge);

  /* ---------- buildings: instanced boxes in three heights ---------- */
  const winTex = track(windowTexture());
  const heights = [5, 9, 14];
  const buckets: { x: number; z: number; w: number; d: number; c: THREE.Color }[][] = [[], [], []];
  const step = phone ? 11 : 8.5;
  const tones = ["#0b2a5a", "#10366f", "#143f82", "#0a2149", "#1a4a94"].map((c) => new THREE.Color(c));
  for (let gx = -78; gx <= 78; gx += step) {
    for (let gz = 6; gz >= -176; gz -= step) {
      const jx = (hash2(gx, gz) - 0.5) * 3;
      const jz = (hash2(gz, gx) - 0.5) * 3;
      const x = gx + jx;
      const z = gz + jz;
      if (Math.abs(z - RIVER_Z) < RIVER_W / 2 + 6) continue;
      if (z > -4 && Math.abs(x + 3) < 14 && z < 12) continue; // clear lot around the store
      if (z < -126 && Math.abs(x) < 24) continue; // clear lot around the house
      if (phone && hash2(gx * 1.7, gz * 0.9) > 0.8 && Math.abs(x) > 30) continue;
      const near = distXZ(x, z);
      const hh = hash2(gx * 0.7, gz * 1.3);
      let b = hh < 0.5 ? 0 : hh < 0.82 ? 1 : 2;
      if (near < 11) b = 0; // low roofs right under the trail
      if (near < 4.5) continue;
      if (Math.abs(x) > 40 && hh > 0.5) b = 2;
      const w = step * (0.45 + hash2(gz, gx * 2.1) * 0.3);
      buckets[b].push({ x, z, w, d: w * (0.8 + hash2(gx, gz * 3) * 0.4), c: tones[Math.floor(hash2(gx + 9, gz - 4) * tones.length)] });
    }
  }
  const m4 = new THREE.Matrix4();
  heights.forEach((h, bi) => {
    const list = buckets[bi];
    if (!list.length) return;
    const geo = track(new THREE.BoxGeometry(1, h, 1));
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let v = 0; v < uv.count; v++) {
      if (v >= 8 && v < 16) uv.setXY(v, 0.01, 0.01); // roof and floor read the black pixel
      else uv.setXY(v, uv.getX(v) * 1.5, uv.getY(v) * (h / 5) * 1.1);
    }
    geo.translate(0, h / 2, 0);
    const mat = track(
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        emissive: "#ffffff",
        emissiveMap: winTex,
        emissiveIntensity: 0.85,
        flatShading: true,
        roughness: 0.95,
      })
    );
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((b, i) => {
      m4.compose(new THREE.Vector3(b.x, 0, b.z), new THREE.Quaternion(), new THREE.Vector3(b.w, 1, b.d));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, b.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  });

  const glow = track(glowTexture());

  /* ---------- the store ---------- */
  const store = new THREE.Group();
  store.position.set(-6, 0, -1);
  const storeBody = new THREE.Mesh(track(new THREE.BoxGeometry(8, 4.4, 6)), track(new THREE.MeshStandardMaterial({ color: "#16418a", flatShading: true, roughness: 0.9 })));
  storeBody.position.y = 2.2;
  store.add(storeBody);
  const awning = new THREE.Mesh(track(new THREE.BoxGeometry(8.6, 0.35, 2)), track(new THREE.MeshStandardMaterial({ color: C.brand, emissive: C.brand, emissiveIntensity: 0.9, flatShading: true })));
  awning.position.set(0, 3.2, 3.5);
  store.add(awning);
  const shopWin = new THREE.Mesh(track(new THREE.PlaneGeometry(5.4, 1.9)), track(new THREE.MeshBasicMaterial({ color: C.window })));
  shopWin.position.set(0, 1.5, 3.02);
  store.add(shopWin);
  const sign = new THREE.Mesh(track(new THREE.BoxGeometry(4, 0.8, 0.2)), track(new THREE.MeshBasicMaterial({ color: C.pale })));
  sign.position.set(0, 4.9, 3.05);
  store.add(sign);
  const storeHalo = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glow, color: C.window, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false })));
  storeHalo.scale.setScalar(16);
  storeHalo.position.set(0, 2, 4.5);
  store.add(storeHalo);
  scene.add(store);

  /* ---------- the doorstep house ---------- */
  const house = new THREE.Group();
  house.position.set(0.6, 0, -160);
  const houseBody = new THREE.Mesh(track(new THREE.BoxGeometry(9, 5, 7)), track(new THREE.MeshStandardMaterial({ color: "#1b4a96", flatShading: true, roughness: 0.9 })));
  houseBody.position.y = 2.5;
  house.add(houseBody);
  const roof = new THREE.Mesh(track(new THREE.ConeGeometry(7.2, 3, 4)), track(new THREE.MeshStandardMaterial({ color: "#0b2a5a", flatShading: true })));
  roof.position.y = 6.5;
  roof.rotation.y = Math.PI / 4;
  house.add(roof);
  const door = new THREE.Mesh(track(new THREE.PlaneGeometry(1.7, 3)), track(new THREE.MeshBasicMaterial({ color: C.window })));
  door.position.set(0, 1.5, 3.52);
  house.add(door);
  const lamp = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glow, color: C.window, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false })));
  lamp.scale.setScalar(12);
  lamp.position.set(0, 2.4, 4.2);
  house.add(lamp);
  const stepSlab = new THREE.Mesh(track(new THREE.BoxGeometry(4, 0.3, 2)), track(new THREE.MeshStandardMaterial({ color: "#6f8fcc", flatShading: true })));
  stepSlab.position.set(0, 0.15, 4.5);
  house.add(stepSlab);
  scene.add(house);
  const DOOR_POS = new THREE.Vector3(0.6, 0.6, -160 + 4.6);

  /* ---------- the trail ---------- */
  const trailUniforms = (wide: number) => ({
    uTime: { value: 0 },
    uHead: { value: 0 },
    uWide: { value: wide },
    cBrand: { value: new THREE.Color(C.brand) },
    cPale: { value: new THREE.Color(C.pale) },
  });
  const mkTrail = (radius: number, wide: number) => {
    const geo = track(new THREE.TubeGeometry(path, phone ? 220 : 340, radius, phone ? 5 : 6, false));
    const mat = track(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: trailUniforms(wide), vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG }));
    const m = new THREE.Mesh(geo, mat);
    scene.add(m);
    return mat;
  };
  const trailCore = mkTrail(0.2, 0);
  const trailGlow = mkTrail(0.75, 1);

  /* ---------- the parcel that travels the trail ---------- */
  const parcel = new THREE.Group();
  const boxMat = track(new THREE.MeshStandardMaterial({ color: "#eaf1ff", emissive: C.pale, emissiveIntensity: 0.9, flatShading: true }));
  const ribbonMat = track(new THREE.MeshBasicMaterial({ color: C.brand }));
  parcel.add(new THREE.Mesh(track(new THREE.BoxGeometry(1.5, 1.1, 1.2)), boxMat));
  const r1 = new THREE.Mesh(track(new THREE.BoxGeometry(1.56, 1.16, 0.28)), ribbonMat);
  const r2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 1.16, 1.26)), ribbonMat);
  parcel.add(r1, r2);
  const parcelHalo = new THREE.Sprite(track(new THREE.SpriteMaterial({ map: glow, color: C.pale, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false })));
  parcelHalo.scale.setScalar(9);
  parcel.add(parcelHalo);
  scene.add(parcel);
  // a slow ring under the parcel, brighter once it rests on the doorstep
  const ringGeo = track(new THREE.TorusGeometry(2, 0.07, 6, 48));
  const ringMat = track(new THREE.MeshBasicMaterial({ color: C.brand, transparent: true, opacity: 0.9 }));
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  scene.add(ring);

  /* ---------- street lamps and stars: points ---------- */
  const lampCount = phone ? 40 : 90;
  const lampPos = new Float32Array(lampCount * 3);
  for (let i = 0; i < lampCount; i++) {
    const s = i / lampCount;
    const p = path.getPointAt(s);
    const side = i % 2 ? 1 : -1;
    lampPos[i * 3] = p.x + side * (9 + hash2(i, 5) * 14);
    lampPos[i * 3 + 1] = 1.2;
    lampPos[i * 3 + 2] = p.z + (hash2(i, 9) - 0.5) * 8;
  }
  const lampGeo = track(new THREE.BufferGeometry());
  lampGeo.setAttribute("position", new THREE.BufferAttribute(lampPos, 3));
  scene.add(new THREE.Points(lampGeo, track(new THREE.PointsMaterial({ map: glow, color: C.window, size: 2.2, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }))));

  if (!phone) {
    const starN = 160;
    const sp = new Float32Array(starN * 3);
    for (let i = 0; i < starN; i++) {
      const a = Math.random() * Math.PI * 2;
      const el = 0.18 + Math.random() * 1.0;
      sp[i * 3] = Math.cos(a) * Math.cos(el) * 520;
      sp[i * 3 + 1] = Math.sin(el) * 520;
      sp[i * 3 + 2] = Math.sin(a) * Math.cos(el) * 520 - 80;
    }
    const sg = track(new THREE.BufferGeometry());
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    scene.add(new THREE.Points(sg, track(new THREE.PointsMaterial({ map: glow, color: C.pale, size: 2, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))));
  }

  /* ---------- camera rig ---------- */
  const camP = new THREE.Vector3();
  const lookP = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const START_CAM = new THREE.Vector3(15, 11, 30);
  const START_LOOK = new THREE.Vector3(-3, 3, -2);
  const END_CAM = new THREE.Vector3(12, 5, -137);
  const END_LOOK = new THREE.Vector3(0.4, 2, -157);

  let target = 0;
  let prog = 0;
  let t = 0;
  let raf = 0;
  let active = false;
  let hidden = document.hidden;
  let lastTs = 0;
  let w = 1;
  let h = 1;

  const resize = () => {
    const r = mount.getBoundingClientRect();
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 0.8 ? 66 : 52;
    camera.updateProjectionMatrix();
  };

  const frame = (dt: number, snap: boolean) => {
    t += dt;
    prog = snap ? target : prog + (target - prog) * Math.min(1, dt * 5);
    // the parcel waits a beat at the store and a beat at the door
    const head = clamp01((prog - 0.07) / 0.86);
    const headEase = head;
    const hp = path.getPointAt(Math.min(0.9999, headEase));

    parcel.position.set(hp.x, hp.y + Math.sin(t * 2) * 0.12, hp.z);
    parcel.rotation.y = t * 0.6;
    const arrived = smooth(clamp01((prog - 0.9) / 0.1));
    if (arrived > 0) {
      parcel.position.lerp(tmpA.copy(DOOR_POS), arrived);
      parcel.rotation.y *= 1 - arrived;
    }
    parcel.scale.setScalar(lerp(1, 1.25, arrived));
    (parcelHalo.material as THREE.SpriteMaterial).opacity = 0.65 + Math.sin(t * 2.4) * 0.2 + arrived * 0.2;
    ring.position.set(parcel.position.x, parcel.position.y - 0.55, parcel.position.z);
    ring.scale.setScalar(1 + (Math.sin(t * 2.2) * 0.5 + 0.5) * (0.35 + arrived * 0.6));
    ringMat.opacity = 0.35 + arrived * 0.5;
    storeHalo.material.opacity = 0.35 + Math.sin(t * 1.6) * 0.1 + (1 - smooth(clamp01(prog / 0.25))) * 0.25;

    trailCore.uniforms.uTime.value = t;
    trailGlow.uniforms.uTime.value = t;
    trailCore.uniforms.uHead.value = Math.min(1.02, head + 0.012);
    trailGlow.uniforms.uHead.value = Math.min(1.02, head + 0.012);
    riverMat.uniforms.uTime.value = t;

    // camera: store overview -> follow behind the parcel -> doorstep
    const camT = clamp01(headEase - 0.05);
    const cp = path.getPointAt(camT);
    const ahead = path.getPointAt(Math.min(1, camT + 0.09));
    camP.set(cp.x + 5, cp.y + 6 + (phone ? 2 : 0), cp.z + 15);
    lookP.set(ahead.x, ahead.y - 2, ahead.z - 4);
    const open = 1 - smooth(clamp01(prog / 0.2));
    camP.lerp(START_CAM, open);
    lookP.lerp(START_LOOK, open);
    const close = smooth(clamp01((prog - 0.84) / 0.16));
    tmpB.copy(END_CAM);
    if (phone) tmpB.x += 3.5, tmpB.z += 4;
    camP.lerp(tmpB, close);
    lookP.lerp(END_LOOK, close);
    camera.position.copy(camP);
    camera.lookAt(lookP);

    // dusk deepens a little on the way
    skyMat.uniforms.uSun.value = lerp(1, 0.35, prog);
    (skyMat.uniforms.cBot.value as THREE.Color).set("#3f6fc4").lerp(new THREE.Color("#143a7a"), prog * 0.7);
    renderer.render(scene, camera);
  };

  const loop = (ts: number) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
    lastTs = ts;
    frame(dt, false);
  };
  const sync = () => {
    const run = active && !hidden;
    if (run && !raf) {
      lastTs = 0;
      raf = requestAnimationFrame(loop);
    } else if (!run && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  const onVis = () => {
    hidden = document.hidden;
    sync();
  };
  const onLostCtx = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  document.addEventListener("visibilitychange", onVis);
  dom.addEventListener("webglcontextlost", onLostCtx);

  resize();
  frame(0.016, true);

  return {
    setProgress: (p) => {
      target = clamp01(p);
    },
    setActive: (on) => {
      active = on;
      sync();
    },
    resize: () => {
      resize();
      frame(0.016, true);
    },
    destroy: () => {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      document.removeEventListener("visibilitychange", onVis);
      dom.removeEventListener("webglcontextlost", onLostCtx);
      scene.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
      });
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      if (dom.parentNode === mount) mount.removeChild(dom);
    },
  };
}
