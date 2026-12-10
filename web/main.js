import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.5, 9000);

// ---- luces ----
const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6b6a4e, 1.0);
const sol = new THREE.DirectionalLight(0xfff1d6, 1.6);
sol.position.set(-300, 500, -200);
scene.add(hemi, sol);

// ---- carga de geometria exportada del modelo ----
async function cargarCapa(nombre, opciones) {
  const [pos, col] = await Promise.all([
    fetch(`data/${nombre}.pos`).then(r => r.arrayBuffer()),
    fetch(`data/${nombre}.col`).then(r => r.arrayBuffer())
  ]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  const rgba = new Uint8Array(col);
  const n = rgba.length / 4;
  const c = new Float32Array(n * 3), a = new Float32Array(n);
  const srgb = new THREE.Color();
  for (let i = 0; i < n; i++) {
    srgb.setRGB(rgba[i * 4] / 255, rgba[i * 4 + 1] / 255, rgba[i * 4 + 2] / 255, THREE.SRGBColorSpace);
    c[i * 3] = srgb.r; c[i * 3 + 1] = srgb.g; c[i * 3 + 2] = srgb.b;
    a[i] = rgba[i * 4 + 3] / 255;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (opciones.alfa) {
    const c4 = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { c4[i * 4] = c[i * 3]; c4[i * 4 + 1] = c[i * 3 + 1]; c4[i * 4 + 2] = c[i * 3 + 2]; c4[i * 4 + 3] = a[i]; }
    g.setAttribute('color', new THREE.BufferAttribute(c4, 4));
  }
  if (opciones.normales) g.computeVertexNormals();
  return g;
}

const capas = {};
async function construir() {
  const mat = (o) => new THREE.MeshLambertMaterial(Object.assign({ vertexColors: true, side: THREE.DoubleSide, flatShading: true }, o));
  const defs = [
    ['Q', { normales: true }, () => mat({})],
    ['T', { normales: true }, () => mat({})],
    ['M', { normales: true }, () => mat({ fog: false })],
    ['G', { normales: true }, () => mat({})],
    ['L', {}, () => new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })],
    ['S', { alfa: true }, () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })],
    ['V', { alfa: true }, () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })],
    ['H', { alfa: true }, () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })]
  ];
  for (const [n, op, mk] of defs) {
    const g = await cargarCapa(n, op);
    const m = mk();
    if (op.alfa) m.vertexColors = true;
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    if (n === 'V' || n === 'H') mesh.renderOrder = 3;
    if (n === 'S') mesh.renderOrder = 1;
    scene.add(mesh);
    capas[n] = mesh;
  }
}

const meta = await fetch('data/meta.json').then(r => r.json());
await construir();
$('cargando').remove();

// ---- letras de edificios ----
const etiquetas = new THREE.Group();
function sprite(txt) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const x = cv.getContext('2d');
  x.font = 'bold 84px system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 12; x.strokeStyle = 'rgba(0,0,0,.75)'; x.strokeText(txt, 128, 68);
  x.fillStyle = '#fff'; x.fillText(txt, 128, 68);
  const t = new THREE.CanvasTexture(cv);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(26, 13, 1); s.renderOrder = 10;
  return s;
}
for (const b of meta.blds) {
  if (b.id.length > 3 || /^CA\d/.test(b.id)) continue;
  const s = sprite(b.id); s.position.set(b.cx, b.H + 11, b.cz); etiquetas.add(s);
}
scene.add(etiquetas);
etiquetas.visible = false;

// ---- estado ----
const EYE = 3.4;
let px = 335, pz = 618, py = EYE, yaw = -0.67, pitch = 0;
let noche = false, aerea = false, ayuda = true;
const keys = {};
const saltos = { 1: [335, 618, -0.67], 2: [606, 150, -1.6], 3: [985, 235, 2.6], 4: [560, 330, 2.9], 5: [1010, 560, -1.57] };

function dentroDeEdificio(x, z, m) {
  for (const b of meta.blds) {
    const dx = x - b.cx, dz = z - b.cz;
    const lx = dx * Math.cos(b.a) + dz * Math.sin(b.a), lz = -dx * Math.sin(b.a) + dz * Math.cos(b.a);
    if (Math.abs(lx) < b.w / 2 + m && Math.abs(lz) < b.d / 2 + m) return b;
  }
  return null;
}

function aplicarAmbiente() {
  const d = new THREE.Color(noche ? 0x0a1226 : 0x9fcdf2);
  scene.background = d;
  scene.fog = new THREE.Fog(d, noche ? 160 : 700, noche ? 900 : 3200);
  hemi.intensity = noche ? 0.35 : 1.0;
  hemi.color.set(noche ? 0x4a5c9a : 0xcfe6ff);
  sol.color.set(noche ? 0x7d8fd0 : 0xfff1d6);
  sol.intensity = noche ? 0.35 : 1.6;
  capas.L.visible = noche;
  capas.H.visible = noche;
  capas.S.visible = !noche;
  $('modo').textContent = `Modo ${noche ? 'noche' : 'día'} · ${aerea ? 'vista aérea' : 'caminando'}`;
}
aplicarAmbiente();

addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyN') { noche = !noche; aplicarAmbiente(); }
  if (e.code === 'KeyV') {
    aerea = !aerea;
    if (aerea) { py = 240; pitch = -0.85; } else { py = EYE; pitch = 0; }
    aplicarAmbiente();
  }
  if (e.code === 'KeyB') etiquetas.visible = !etiquetas.visible;
  if (e.code === 'KeyH') { ayuda = !ayuda; $('ayuda').style.display = ayuda ? '' : 'none'; }
  const k = e.code.startsWith('Digit') ? Number(e.code.slice(5)) : 0;
  if (saltos[k]) { [px, pz, yaw] = saltos[k]; }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });

const lienzo = renderer.domElement;
$('inicio').addEventListener('click', () => { $('inicio').style.display = 'none'; lienzo.requestPointerLock?.(); });
lienzo.addEventListener('click', () => lienzo.requestPointerLock?.());
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== lienzo) return;
  yaw += e.movementX * 0.0025;
  pitch = Math.max(-1.45, Math.min(1.45, pitch - e.movementY * 0.0025));
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

let t0 = performance.now(), nombreAnt = '';
function bucle(t) {
  const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
  if (keys.ArrowLeft) yaw -= 1.8 * dt;
  if (keys.ArrowRight) yaw += 1.8 * dt;
  if (keys.ArrowUp) pitch = Math.min(1.45, pitch + 1.4 * dt);
  if (keys.ArrowDown) pitch = Math.max(-1.45, pitch - 1.4 * dt);
  const v = (keys.ShiftLeft || keys.ShiftRight ? 70 : 28) * (aerea ? 4 : 1);
  let ax = 0, az = 0;
  const fx = Math.cos(yaw), fz = Math.sin(yaw);
  if (keys.KeyW) { ax += fx; az += fz; }
  if (keys.KeyS) { ax -= fx; az -= fz; }
  if (keys.KeyD) { ax -= fz; az += fx; }
  if (keys.KeyA) { ax += fz; az -= fx; }
  const l = Math.hypot(ax, az);
  if (l > 0) {
    ax = ax / l * v * dt; az = az / l * v * dt;
    if (aerea) { px += ax; pz += az; }
    else {
      if (!dentroDeEdificio(px + ax, pz, 2.4)) px += ax;
      if (!dentroDeEdificio(px, pz + az, 2.4)) pz += az;
    }
  }
  if (aerea) {
    if (keys.KeyQ) py = Math.min(900, py + 120 * dt);
    if (keys.KeyE) py = Math.max(30, py - 120 * dt);
  }
  camera.position.set(px, py, pz);
  camera.lookAt(px + Math.cos(yaw) * Math.cos(pitch), py + Math.sin(pitch), pz + Math.sin(yaw) * Math.cos(pitch));
  // edificio mas cercano (nombre en pantalla)
  if (!aerea) {
    let mejor = null, md = 60;
    for (const b of meta.blds) { const d = Math.hypot(px - b.cx, pz - b.cz); if (d < md) { md = d; mejor = b; } }
    const nm = mejor ? mejor.nombre : '';
    if (nm !== nombreAnt) { $('nombre').textContent = nm; nombreAnt = nm; }
  } else if (nombreAnt) { $('nombre').textContent = ''; nombreAnt = ''; }
  renderer.render(scene, camera);
  requestAnimationFrame(bucle);
}
requestAnimationFrame(bucle);
