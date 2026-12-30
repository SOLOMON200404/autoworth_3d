import * as THREE from "three";
import { OrbitControls } from "three/addons/OrbitControls.js";
import { RoomEnvironment } from "three/addons/RoomEnvironment.js";

const $ = (id) => document.getElementById(id);
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const lakh = (n) =>
  "₹" + (n / 1e5).toFixed(n >= 1e7 ? 0 : 2).replace(/\.?0+$/, "") + " L";
const SEG_COLOR = {
  Budget: 0xff8844,
  "Mid-range": 0xffb454,
  Premium: 0xb58bff,
};
const COLORS = {
  Pearl: "#e8ecf4",
  Midnight: "#1a2140",
  Crimson: "#d4264a",
  Ocean: "#1f7bd8",
  Emerald: "#17a374",
  Sunset: "#ff8a3d",
};

/* ---------- generic helpers ---------- */
function makeRenderer(canvas) {
  try {
    const r = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (w && h) r.setSize(w, h, false);
    return r;
  } catch (e) {
    console.warn("WebGL unavailable; showing animated car fallback", e);
    makeCarFallback(canvas);
    return null;
  }
}
function makeCarFallback(canvas) {
  const root = document.createElement("div");
  root.className =
    "car-fallback " +
    (canvas.id === "heroCanvas" ? "hero-fallback" : "studio-fallback");
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `<div class="fallback-platform"></div><div class="fallback-spin"><div class="fallback-car">
    <div class="fallback-shell"></div><div class="fallback-cabin"></div><div class="fallback-glass"></div>
    <i class="fallback-wheel wheel-a"></i><i class="fallback-wheel wheel-b"></i>
    <i class="fallback-wheel wheel-c"></i><i class="fallback-wheel wheel-d"></i>
    <i class="fallback-light light-a"></i><i class="fallback-light light-b"></i>
  </div></div>`;
  root.style.setProperty(
    "--car-color",
    canvas.id === "heroCanvas" ? COLORS.Crimson : COLORS.Pearl,
  );
  canvas.after(root);
  canvas.style.opacity = "0";
  canvas._carFallback = root;
  return root;
}
function fit(renderer, camera, canvas) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  if (
    canvas.width !== Math.floor(w * renderer.getPixelRatio()) ||
    canvas.height !== Math.floor(h * renderer.getPixelRatio())
  ) {
    renderer.setSize(w, h, false);
  }
  if (camera.aspect !== w / h) {
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
}
function whenVisible(el, cb) {
  let vis = true;
  new IntersectionObserver(
    (e) => {
      vis = e[0].isIntersecting;
      cb(vis);
    },
    { threshold: 0.01 },
  ).observe(el);
  return () => vis;
}
function envMap(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  const t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  return t;
}
/* ---------- procedural 3D car ---------- */
const STYLES = {
  hatch: {
    name: "Hatchback",
    L: 3.7,
    W: 1.62,
    H: 0.66,
    c1: -1.48,
    c2: 1.03,
    T: 1.3,
    wr: 0.34,
    base: 0.26,
  },
  sedan: {
    name: "Sedan",
    L: 4.5,
    W: 1.72,
    H: 0.68,
    c1: -1.48,
    c2: 1.26,
    T: 1.27,
    wr: 0.36,
    base: 0.26,
  },
  suv: {
    name: "SUV",
    L: 4.6,
    W: 1.85,
    H: 0.92,
    c1: -1.9,
    c2: 1.35,
    T: 1.72,
    wr: 0.46,
    base: 0.38,
  },
};
function styleFor(engine, power) {
  return engine >= 1750 || power >= 115
    ? "suv"
    : engine >= 1250 || power >= 85
      ? "sedan"
      : "hatch";
}

function buildCar(styleKey, colorHex) {
  const S = STYLES[styleKey];
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({
    color: colorHex,
    metalness: 0.35,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
  });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1020,
    metalness: 0.45,
    roughness: 0.16,
    clearcoat: 1,
  });
  const dark = new THREE.MeshStandardMaterial({
    color: 0x0a0c14,
    roughness: 0.7,
    metalness: 0.3,
  });
  const hl = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xbfeaff,
    emissiveIntensity: 2.2,
  });
  const tl = new THREE.MeshStandardMaterial({
    color: 0xff2a44,
    emissive: 0xff2a44,
    emissiveIntensity: 1.8,
  });
  const rim = new THREE.MeshStandardMaterial({
    color: 0xcfd6e6,
    metalness: 1,
    roughness: 0.22,
  });

  // lower body (side profile extruded across width)
  const b = new THREE.Shape();
  const L = S.L / 2,
    y0 = S.base,
    H = S.H;
  b.moveTo(-L + 0.18, y0);
  b.lineTo(L - 0.18, y0);
  b.quadraticCurveTo(L, y0, L, y0 + 0.2);
  b.lineTo(L, H - 0.14);
  b.quadraticCurveTo(L, H, L - 0.28, H + 0.02); // hood nose
  b.lineTo(-L + 0.25, H + 0.02);
  b.quadraticCurveTo(-L, H, -L, H - 0.16);
  b.lineTo(-L, y0 + 0.2);
  b.quadraticCurveTo(-L, y0, -L + 0.18, y0);
  const bodyGeo = new THREE.ExtrudeGeometry(b, {
    depth: S.W - 0.16,
    bevelEnabled: true,
    bevelSize: 0.08,
    bevelThickness: 0.08,
    bevelSegments: 5,
    curveSegments: 14,
  });
  bodyGeo.translate(0, 0, -(S.W - 0.16) / 2);
  const body = new THREE.Mesh(bodyGeo, paint);
  g.add(body);

  // cabin (glass) + roof cap
  const c = new THREE.Shape();
  c.moveTo(S.c1, H);
  c.lineTo(S.c1 + (styleKey === "sedan" ? 0.64 : 0.24), S.T);
  c.lineTo(S.c2 - 0.5, S.T);
  c.lineTo(S.c2, H);
  const cabGeo = new THREE.ExtrudeGeometry(c, {
    depth: S.W - 0.42,
    bevelEnabled: true,
    bevelSize: 0.05,
    bevelThickness: 0.05,
    bevelSegments: 3,
  });
  cabGeo.translate(0, 0, -(S.W - 0.42) / 2);
  g.add(new THREE.Mesh(cabGeo, glass));
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(
      S.c2 - S.c1 - (styleKey === "sedan" ? 1.04 : 0.64),
      0.06,
      S.W - 0.38,
    ),
    paint,
  );
  roof.position.set(
    (S.c1 + (styleKey === "sedan" ? 0.64 : 0.24) + S.c2 - 0.5) / 2 - 0.03,
    S.T + 0.045,
    0,
  );
  g.add(roof);

  function detail(x, y, z, w, h, d, material) {
    const part = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    part.position.set(x, y, z);
    g.add(part);
  }
  for (const side of [-1, 1]) {
    const z = side * (S.W / 2);
    detail(-0.22, (S.T + H) / 2, z - side * 0.156, 0.078, S.T - H, 0.038, dark);
    detail(
      (S.c1 + S.c2) / 2,
      H + 0.04,
      z - side * 0.108,
      S.c2 - S.c1,
      0.035,
      0.16,
      paint,
    );
    detail(-0.22, (H + y0) / 2, z, 0.009, H - y0, 0.009, dark);
    detail(0, y0 - 0.045, z, 0.98 * S.L, 0.055, 0.025, dark);
    for (const pos of [-0.86, -0.06])
      detail(pos, H - 0.015, z, 0.15, 0.029, 0.035, rim);
    detail(L + 0.054, H - 0.16, side * S.W * 0.26, 0.078, 0.055, 0.48, hl);
  }
  detail(L + 0.067, y0 + 0.012, 0, 0.065, 0.082, S.W * 0.73, dark);
  for (const height of [0.06, 0.12])
    detail(L + 0.09, y0 + height, 0, 0.035, 0.018, S.W * 0.48, rim);
  // wheels
  const wheel = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(S.wr, S.wr, 0.26, 36),
    dark,
  );
  tire.rotation.x = Math.PI / 2;
  const rm = new THREE.Mesh(
    new THREE.CylinderGeometry(S.wr * 0.68, S.wr * 0.68, 0.28, 24),
    dark,
  );
  rm.rotation.x = Math.PI / 2;
  wheel.add(tire, rm);
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(S.wr * 0.17, S.wr * 0.17, 0.32, 24),
    rim,
  );
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  for (const sign of [-1, 1]) {
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(S.wr * 0.66, 0.017, 6, 36),
      rim,
    );
    lip.position.z = sign * 0.145;
    wheel.add(lip);
  }
  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(
      new THREE.BoxGeometry(S.wr * 1.2, 0.047, 0.3),
      rim,
    );
    sp.rotation.z = (i / 5) * Math.PI;
    wheel.add(sp);
  }
  g.userData.wheels = [];
  const wx = S.L * 0.31,
    wz = S.W / 2 - 0.1;
  [
    [wx, wz],
    [wx, -wz],
    [-wx, wz],
    [-wx, -wz],
  ].forEach(([x, z]) => {
    const w = wheel.clone();
    w.position.set(x, S.wr, z);
    g.add(w);
    g.userData.wheels.push(w);
  });

  // lights, grille, mirrors
  [-1, 1].forEach((s) => {
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.11, 0.34), hl);
    h.position.set(L + 0.05, H - 0.2, s * (S.W / 2 - 0.34));
    g.add(h);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.1, 0.34), tl);
    t.position.set(-L - 0.05, H - 0.2, s * (S.W / 2 - 0.34));
    g.add(t);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.08), paint);
    m.position.set(S.c2 - 0.55, H + 0.14, s * (S.W / 2 - 0.02));
    g.add(m);
  });
  const grille = new THREE.Mesh(
    new THREE.BoxGeometry(0.05, 0.14, S.W * 0.34),
    dark,
  );
  grille.position.set(L + 0.07, H - 0.34, 0);
  g.add(grille);
  const beam = new THREE.PointLight(0xbfeaff, 1.2, 6);
  beam.position.set(L + 0.6, H - 0.2, 0);
  g.add(beam);

  g.userData.paint = paint;
  g.userData.style = S;
  g.userData.span = S.L;
  g.position.y = 0;
  return g;
}
function disposeGroup(g) {
  g.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material)
      (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) =>
        m.dispose(),
      );
  });
}

function addPlatform(scene, color = 0xff8844) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CylinderGeometry(3.6, 3.8, 0.12, 80),
    new THREE.MeshStandardMaterial({
      color: 0x0c1226,
      metalness: 0.22,
      roughness: 0.72,
    }),
  );
  disc.position.y = -0.06;
  g.add(disc);
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(3.45, 3.6, 96),
    new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.002;
  g.add(ring);
  const ring2 = new THREE.Mesh(
    new THREE.RingGeometry(2.4, 2.43, 96),
    new THREE.MeshBasicMaterial({
      color: 0xb9cadd,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.5,
    }),
  );
  ring2.rotation.x = -Math.PI / 2;
  ring2.position.y = 0.003;
  g.add(ring2);
  scene.add(g);
  return { g, ring, ring2 };
}

/* ---------- STUDIO scene (reactive car) ---------- */
const studio = {};
function initStudio() {
  const canvas = $("carCanvas");
  studio.canvas = canvas;
  studio.color = "#ff6029";
  const r = makeRenderer(canvas);
  if (!r) {
    studio.styleKey = "hatch";
    return;
  }
  const scene = new THREE.Scene();
  scene.environment = envMap(r);
  const cam = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  cam.position.set(5.0, 1.95, 5.85);
  const controls = new OrbitControls(cam, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 4.5;
  controls.maxDistance = 12;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.target.set(0, 0.35, 0);
  controls.autoRotate = false;
  controls.autoRotateSpeed = 1.6;
  const plat = addPlatform(scene);
  scene.add(new THREE.AmbientLight(0xffffff, 0.4));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(4, 6, 3);
  scene.add(key);
  const rimL = new THREE.PointLight(0xb9cadd, 50, 20);
  rimL.position.set(-5, 2, -4);
  scene.add(rimL);
  Object.assign(studio, {
    r,
    scene,
    cam,
    controls,
    plat,
    canvas,
    car: null,
    color: "#ff6029",
    styleKey: null,
  });
  let dirty = true;
  const invalidate = () => {
    dirty = true;
  };
  studio.invalidate = invalidate;
  controls.addEventListener("change", invalidate);
  new ResizeObserver(invalidate).observe(canvas);
  const vis = whenVisible(canvas, invalidate);
  function loop() {
    requestAnimationFrame(loop);
    if (document.hidden || !vis()) return;
    controls.update();
    if (!dirty) return;
    dirty = false;
    fit(r, cam, canvas);
    r.render(scene, cam);
  }
  requestAnimationFrame(loop);
}
function setCar(styleKey) {
  if (!studio.r) {
    studio.styleKey = styleKey;
    if (studio.canvas?._carFallback)
      studio.canvas._carFallback.dataset.style = styleKey;
    if ($("styleChip")) $("styleChip").textContent = STYLES[styleKey].name;
    return;
  }
  if (studio.car) {
    studio.scene.remove(studio.car);
    disposeGroup(studio.car);
  }
  const car = buildCar(styleKey, studio.color);
  studio.car = car;
  studio.styleKey = styleKey;
  studio.targetScale =
    styleKey === "suv" ? 0.95 : styleKey === "sedan" ? 0.92 : 1.02;
  car.scale.setScalar(studio.targetScale);
  studio.scene.add(car);
  studio.invalidate();
  $("styleChip").textContent = STYLES[styleKey].name;
}
function setPaint(hex) {
  studio.color = hex;
  studio.invalidate?.();
  if (studio.car) studio.car.userData.paint.color.set(hex);
  if (studio.canvas?._carFallback)
    studio.canvas._carFallback.style.setProperty("--car-color", hex);
}

export function rotate(enabled) {
  if (studio.controls) studio.controls.autoRotate = enabled;
  else if (studio.canvas?._carFallback)
    studio.canvas._carFallback.querySelector(
      ".fallback-spin",
    ).style.animationPlayState = enabled ? "running" : "paused";
}
export function mount() {
  initStudio();
  let last;
  function change(style, paint) {
    if (last !== style) setCar(style);
    setPaint(paint);
    last = style;
  }
  return change;
}
