// 3D model of the machine. Millimetres, Z up, +Y is the front: the same axes as print/synthetix_v2.py.
// Printed parts come from parts.json (the real print files). Bought parts are drawn here in detail.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

export const COLOURS = { R: '#C4706A', G: '#5F937A', B: '#5F83AC', X: '#9BA2A5' };
const CAP_COLOURS = { R: '#c23b34', G: '#2f8a5b', B: '#2f69ad', X: '#eceae4', unknown: '#d9d5ca' };

// positions, copied from synthetix_v2.py
const CX = 160, CY = 60, TX = 123, ZG = 226, REST = 236, DECK = 258.6, SLIDER_TOP = 270.6, CHUTE_END = 84;
const SX = 85, SY = 47, GATE = [128, 220], CUP_R = 120, CAP_H = 14, SLOPE = Math.tan(25 * Math.PI / 180);
const floorZ = u => 92 + SLOPE * (100 - u);           // chute floor height at distance u from its axis
const D = Math.PI / 180;

const mat = (color, roughness = .6, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
const M = {
  pcb: mat('#2c5f8a', .55), uno: mat('#1f6f78', .5), black: mat('#26282a', .55), chip: mat('#1b1c1e', .4), steel: mat('#c3c8ca', .3, .9),
  gold: mat('#d8b25a', .35, .9), white: mat('#f3f1ea', .5), servo: mat('#3f6fae', .3, 0, { transparent: true, opacity: .93 }),
  glass: mat('#0d1418', .08, .2), psu: mat('#2f3335', .7), red: mat('#c4413a', .35), dark: mat('#3b3f42', .6),
  clearLed: mat('#dfe8f5', .15), wood: mat('#d8b78c', .8),
};

function box(w, d, h, m, x = 0, y = 0, z = 0) {       // x, y, z = low corner
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), m);
  o.position.set(x + w / 2, y + d / 2, z + h / 2);
  return o;
}
function rod(r, h, m, x = 0, y = 0, z = 0, axis = 'z', r2 = r) {   // x, y, z = centre of the starting face
  const g = new THREE.CylinderGeometry(r2, r, h, 32);
  g.translate(0, h / 2, 0);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
}
function softBox(w, d, h, r, m, x, y, z) {            // rounded on every edge; x, y, z = centre
  const b = Math.min(1.5, r), s = new THREE.Shape(), a = w / 2 - b, c = h / 2 - b, q = Math.max(.1, r - b);
  s.moveTo(-a + q, -c); s.lineTo(a - q, -c); s.quadraticCurveTo(a, -c, a, -c + q); s.lineTo(a, c - q); s.quadraticCurveTo(a, c, a - q, c);
  s.lineTo(-a + q, c); s.quadraticCurveTo(-a, c, -a, c - q); s.lineTo(-a, -c + q); s.quadraticCurveTo(-a, -c, -a + q, -c);
  const g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 4, curveSegments: 10 });
  g.translate(0, 0, -(d - 2 * b) / 2); g.rotateX(Math.PI / 2);
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  return o;
}
const group = (...items) => { const g = new THREE.Group(); g.add(...items); return g; };

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function label(text, w, h, { bg = 'transparent', fg = '#fff', px = 40 } = {}) {
  const t = canvasTexture(256, Math.round(256 * h / w), (c, W, H) => {
    if (bg !== 'transparent') { c.fillStyle = bg; c.fillRect(0, 0, W, H); }
    c.fillStyle = fg; c.font = `600 ${px}px "Avenir Next", Plex, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, W / 2, H / 2);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: .7 }));
}

// Smooth normals on round parts, sharp ones on real edges.
export function partGeometry({ v, f }) {
  const n = f.length / 3, pos = new Float32Array(f.length * 3), face = [], at = new Map();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let t = 0; t < n; t++) {
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) pos[t * 9 + k * 3 + a] = v[f[t * 3 + k] * 3 + a];
    A.fromArray(pos, t * 9); B.fromArray(pos, t * 9 + 3); C.fromArray(pos, t * 9 + 6);
    face.push(B.clone().sub(A).cross(C.clone().sub(A)));
    for (let k = 0; k < 3; k++) {
      const key = [0, 1, 2].map(a => Math.round(pos[t * 9 + k * 3 + a] * 10)).join();
      if (!at.has(key)) at.set(key, []);
      at.get(key).push(t);
    }
  }
  const unit = face.map(x => x.clone().normalize()), nor = new Float32Array(pos.length), sum = new THREE.Vector3();
  for (let i = 0; i < f.length; i++) {
    const t = Math.floor(i / 3), key = [0, 1, 2].map(a => Math.round(pos[i * 3 + a] * 10)).join();
    sum.set(0, 0, 0);
    for (const o of at.get(key)) if (unit[o].dot(unit[t]) > .85) sum.add(face[o]);
    sum.normalize().toArray(nor, i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

// Printed plastic with faint layer lines. They fade out when they would be thinner than a pixel.
export function plastic(color, more = {}) {
  const m = mat(color, .62, 0, more);
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float layer = vObj.z * 6.2832 / .8;
        normal = normalize(normal + .13 * (1. - smoothstep(.5, 2.4, fwidth(layer))) * cos(layer) * (viewMatrix * vec4(0., 0., 1., 0.)).xyz);`);
  };
  return m;
}

function capGeometry() {                              // hollow, ribbed bottle cap, base at z = 0
  const p = [[13.7, 0], [15, 0], [15, .9], [15, 1], [15, 10.9], [15, 11], [14.8, 12.6], [14, 13.6], [13, 14], [0, 14], [0, 12.6], [13.7, 12.6], [13.7, 0]];
  const g = new THREE.LatheGeometry(p.map(q => new THREE.Vector2(...q)), 144), a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const y = a.getY(i), r = Math.hypot(a.getX(i), a.getZ(i));
    if (r > 14.95 && y >= .95 && y <= 10.95 && Math.floor(i / p.length) % 3 === 0) { a.setX(i, a.getX(i) * .955); a.setZ(i, a.getZ(i) * .955); }
  }
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function servo() {                                    // MG90S. Origin on the shaft, z = 0 at the top of the body
  const g = group(softBox(22.5, 12.2, 22.7, 1.2, M.servo, 5.55, 0, -11.35), box(32.5, 12.2, 2.5, M.servo, -10.7, -6.1, -6.8),
    rod(5.9, 3, M.servo), rod(2.9, 3, M.servo, 8, 0, 0), rod(2.4, 5.5, M.gold), box(4, 5, 3, M.black, 15.4, -2.5, -21));
  for (const x of [-8.4, 19.5]) g.add(rod(1.4, .3, M.steel, x, 0, -4.2));
  const l = label('MG90S', 17, 8, { bg: '#f4f1e6', fg: '#25383a', px: 58 });
  l.rotation.x = Math.PI / 2; l.position.set(5.5, -6.2, -14);
  g.add(l);
  return g;
}

function irModule() {                                 // FC-51. LEDs point to -X, the LED end is at x = -31
  const lamp = mat('#3a5a4a', .4, 0, { emissive: '#3dff8f', emissiveIntensity: 0 });
  const g = group(box(26, 14, 1.6, M.pcb, -26, -7, 0), rod(2.4, 6, M.clearLed, -24, -3.6, 3.6, 'x'), rod(2.4, 6, M.chip, -24, 3.6, 3.6, 'x'),
    box(6.6, 6.6, 5, mat('#3f78b8', .5), -13, -6, 1.6), rod(1.7, .5, M.gold, -9.7, -2.7, 6.6), box(5, 4, 1.4, M.chip, -14, 1.8, 1.6),
    box(2.2, 1.4, 1, mat('#e06a5f', .4, 0, { emissive: '#ff5040', emissiveIntensity: .8 }), -5, -5.6, 1.6), box(2.6, 1.8, 1.2, lamp, -5, 3.4, 1.6), box(2.5, 7.6, 2.5, M.black, -2.5, -3.8, 1.6));
  g.children[1].rotation.y = g.children[2].rotation.y = Math.PI;
  for (const y of [-2.54, 0, 2.54]) g.add(box(7, .6, .6, M.gold, -1, y - .3, 2.6));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color: '#35e08a', transparent: true, depthWrite: false, opacity: 0 }));
  halo.scale.setScalar(34); halo.position.set(-8, 3, 8);
  g.add(halo);
  g.userData.set = on => { lamp.emissiveIntensity = on ? 3 : 0; halo.material.opacity = on ? .85 : 0; };
  return g;
}
const GLOW = canvasTexture(64, 64, c => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
});

function wire(points, color, r = .8) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal'), point = curve.getPoint;
  curve.getPoint = function (u, out) {                // never through the wood
    const p = point.call(this, u, out), over = p.x > -2 && p.x < 322;
    if (over) { p.y = Math.max(p.y, 7 + r); p.z = Math.max(p.z, r + .2); }
    return p;
  };
  return new THREE.Mesh(new THREE.TubeGeometry(curve, 70, r, 8), mat(color, .5));
}
const loom = (points, colours) => colours.map((c, i) => {
  const o = (i - (colours.length - 1) / 2) * 1.8;
  return wire(points.map(([x, y, z], k) => k === 0 || k === points.length - 1 ? [x + o, y, z] : [x + o, y, z + o * .4]), c);
});

export class Machine {
  static async create(canvas) {
    const data = await (await fetch('parts.json')).json();
    return new Machine(canvas, data);
  }

  constructor(canvas, data) {
    this.canvas = canvas;
    this.angles = { R: 36, G: 72, X: 108, B: 144 };
    this.fast = false;
    this.waiting = [];
    this.moving = [];
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.ratio = Math.min(devicePixelRatio, 2);
    this.scene = new THREE.Scene();
    this.root = new THREE.Group();
    this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(30, 1, 20, 4000);
    this.camera.up.set(0, 0, 1);
    this.eye = new THREE.PerspectiveCamera(38, 1.6, 4, 400);        // what the webcam sees
    this.eye.up.set(0, 0, 1); this.eye.position.set(CX, 158, 245); this.eye.lookAt(CX, CY, 242);
    this.light();
    this.build(data);
    this.root.traverse(o => { if (o.isMesh) { o.castShadow = !o.material.transparent || o.material === M.servo; o.receiveShadow = true; } });
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: .08, minDistance: 120, maxDistance: 1500, maxPolarAngle: 1.62, zoomSpeed: .7 });
    this.controls.addEventListener('start', () => { this.goal = null; this.current_view = null; this.onmove?.(); });
    this.view('all', true);
    this.reset({});
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    this.last = performance.now();
    this.renderer.setAnimationLoop(t => this.frame(t));
  }

  light() {
    const env = new THREE.Scene(), glow = (c, k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide });
    env.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ color: '#cdd2cb', side: THREE.BackSide })));
    const panel = (w, h, x, y, z, k) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow('#fffaf0', k)); p.position.set(x, y, z); p.lookAt(0, 0, 0); env.add(p); };
    panel(40, 26, 0, 12, 34, 5); panel(16, 34, -36, 16, 6, 3.2); panel(12, 30, 36, 18, 8, 2);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(env, .03).texture;
    this.scene.environmentIntensity = .62;
    const sun = this.sun = new THREE.DirectionalLight('#fff4e2', 2.1);
    sun.position.set(-160, 420, 720); sun.target.position.set(160, 110, 130);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0006; sun.shadow.normalBias = .8;
    Object.assign(sun.shadow.camera, { left: -330, right: 330, top: 330, bottom: -330, near: 200, far: 1500 });
    this.scene.add(sun, sun.target);
    this.boxLight = new THREE.PointLight('#fff8ea', 0, 62, 1.6);
    this.boxLight.position.set(176, CY, 246);
    this.scene.add(this.boxLight);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 64), new THREE.ShadowMaterial({ opacity: .16 }));
    ground.position.z = -6.2; ground.receiveShadow = true;
    this.scene.add(ground);
  }

  build({ parts, bolts }) {
    const add = (...o) => this.root.add(...o);
    const sage = plastic('#e9ece4'), moving = plastic('#8fb3a1');
    this.see = [];                                    // parts that can turn transparent
    const lines = new THREE.LineBasicMaterial({ color: '#25383A', transparent: true, opacity: .2 });
    const printed = (id, m, clear) => {
      const g = partGeometry(parts[id]), own = clear ? plastic('#e9ece4', { transparent: true, side: THREE.DoubleSide }) : m;
      const o = new THREE.Mesh(g, own);
      o.name = id;
      o.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 32), lines));
      if (clear) { o.renderOrder = 3; this.see.push(own); }
      return o;
    };
    const about = (x, y, z, ...items) => {            // group that turns around a point
      const g = new THREE.Group(), inner = new THREE.Group();
      g.position.set(x, y, z); inner.position.set(-x, -y, -z); inner.add(...items); g.add(inner); add(g);
      return g;
    };

    // wood
    const grain = canvasTexture(1024, 1024, (c, w, h) => {
      c.fillStyle = '#d9ba92'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const y = Math.random() * h, x = Math.random() * w, l = 60 + Math.random() * 420;
        c.strokeStyle = Math.random() < .5 ? 'rgba(120,84,44,.075)' : 'rgba(255,240,214,.11)'; c.lineWidth = .5 + Math.random() * 1.8;
        c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + l * .3, y + 3, x + l * .6, y - 3, x + l, y + 1); c.stroke();
      }
    });
    const wood = mat('#ffffff', .82, 0, { map: grain });
    add(softBox(320, 250, 6, 1, M.wood, 160, 125, -3), softBox(320, 6, 420, 1, M.wood, 160, 3, 210));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(319, 249), wood), back = new THREE.Mesh(new THREE.PlaneGeometry(319, 419), wood);
    top.position.set(160, 125, .06); back.position.set(160, 6.06, 210); back.rotation.set(Math.PI / 2, Math.PI, 0);
    add(top, back);

    // printed parts
    for (const id of ['collar_low', 's1_bracket', 's2_shelf', 'rail_back', 'rail_front']) add(printed(id, sage));
    for (const id of ['cam_post', 'cam_plate', 'stick_red', 'stick_green', 'stick_blue', 'stick_other']) add(printed(id, M.wood));
    for (const id of ['angle_1', 'angle_2', 'spacers']) add(printed(id, M.steel));
    add(printed('tube', sage, true), printed('head', sage, true));
    this.slider = group(printed('slider', moving)); add(this.slider);
    this.crank = about(SX, SY, 0, printed('crank', moving));
    this.gate = about(GATE[0], 0, GATE[1], printed('gate_flap', moving));
    this.chute = about(CX, CY, 0, printed('chute', moving));

    // screws
    const boltG = new THREE.CylinderGeometry(2.75, 2.75, 3, 24), hexG = new THREE.CylinderGeometry(1.45, 1.45, .4, 6), washerG = new THREE.CylinderGeometry(3.6, 3.6, .6, 28);
    for (const b of bolts) {
      const g = new THREE.Group();
      const head = new THREE.Mesh(boltG, M.steel), hex = new THREE.Mesh(hexG, M.chip), washer = new THREE.Mesh(washerG, M.steel);
      head.position.y = 2.1; hex.position.y = 3.5; washer.position.y = .3;
      g.add(head, hex, washer);
      if (b.face !== 'panel') g.rotation.x = Math.PI / 2;
      g.position.set(b.x, b.y, b.z);
      add(g);
    }

    // servos
    const s3 = servo(), s2 = servo(), s1 = servo();
    s3.position.set(SX, SY, 252.9); s2.position.set(CX, CY, floorZ(0) - 15);
    s1.rotation.x = -Math.PI / 2; s1.position.set(GATE[0], 31.9, GATE[1]);
    add(s1, s2, s3);

    // colour sensor on the +X wall of the light box
    const led = this.scanLed = mat('#fffdf2', .3, 0, { emissive: '#fff4d8', emissiveIntensity: .4 });
    const tcs = group(box(1.6, 28.4, 28.4, M.black, 0, -14.2, -14.2), rod(6, 6.5, M.chip, 0, 0, 0, 'x'), rod(4, .3, M.glass, 6.5, 0, 0, 'x'));
    for (const [y, z] of [[-8, -8], [8, -8], [-8, 8], [8, 8]]) tcs.add(rod(2.3, 6, led, 0, y, z, 'x'));
    for (const z of [-12.6, 12.6]) for (let i = 0; i < 5; i++) tcs.add(box(9, .6, .6, M.gold, -9, -5.4 + i * 2.54, z));
    for (const c of tcs.children.slice(1, 7)) { c.rotation.y = Math.PI; c.position.x = 0; }
    tcs.children[2].position.x = -6.4;
    tcs.children.slice(7).forEach(c => { c.position.x = 5.5; });
    tcs.position.set(185, CY, 237.6); add(tcs);

    // IR sensors: one at the light box, one per cup
    this.boxIR = irModule(); this.boxIR.rotation.z = Math.PI; this.boxIR.position.set(103, CY + 5, 240.6); add(this.boxIR);
    this.seat = {};
    for (const a of [36, 72, 108, 144]) {
      const m = irModule(), r = CUP_R + 51;
      m.position.set(CX + r * Math.cos(a * D), CY + r * Math.sin(a * D), 86); m.rotation.z = a * D;
      const cup = this.cup(); cup.position.set(CX + CUP_R * Math.cos(a * D), CY + CUP_R * Math.sin(a * D), 0);
      this.seat[a] = { ir: m, cup, caps: [] };
      add(m, cup);
    }

    // webcam, lens towards the light box
    const cam = group(softBox(62, 24, 30, 6, M.black, 0, 0, 0), rod(12.5, 3, M.dark, 0, -12, 0, 'y'), rod(10, 4.5, M.chip, 0, -12, 0, 'y'), rod(7, 5, M.glass, 0, -12, 0, 'y'),
      box(12, 12, 24, M.black, -6, -4, -38), softBox(46, 34, 5, 2, M.black, 0, 4, -40), rod(1.2, .6, this.camLed = mat('#567', .4, 0, { emissive: '#5fb0ff', emissiveIntensity: .3 }), 21, -12, 6, 'y'));
    for (const i of [1, 2, 3, 6]) { cam.children[i].geometry.rotateX(Math.PI); }
    const hd = label('1080p', 14, 5, { fg: '#cfd6d8', px: 60 }); hd.rotation.set(Math.PI / 2, 0, 0); hd.position.set(-20, -12.2, -9); cam.add(hd);
    cam.position.set(CX, 172, 241); add(cam);

    // Arduino Uno
    const uno = group(box(68.6, 53.3, 1.6, M.uno), box(16, 12, 10.8, M.steel, -6.5, 31.5, 1.6), box(13.5, 9, 10.8, M.black, -2, 3.3, 1.6), box(35.5, 7.6, 4, M.chip, 28, 11, 1.6),
      box(8, 8, 1.2, M.chip, 20, 32, 1.6), box(47, 2.6, 8.5, M.black, 18, 49.6, 1.6), box(37, 2.6, 8.5, M.black, 27, 1.2, 1.6), softBox(11, 4.6, 3.4, 1.4, M.steel, 23, 24, 3.4), box(6, 6, 3, M.white, 6, 45.5, 1.6), rod(1.7, 1.4, M.red, 9, 48.5, 4.6),
      rod(3.2, 6, M.steel, 12, 18, 1.6), rod(3.2, 6, M.steel, 12, 26, 1.6));
    for (let i = 0; i < 14; i++) for (const y of [10.2, 18.6]) uno.add(box(.6, .8, 2.6, M.steel, 29.2 + i * 2.54, y, 1.6));
    const un = label('UNO', 18, 8, { px: 110 }); un.position.set(48, 33, 1.7); un.rotation.z = Math.PI; uno.add(un);
    this.power = mat('#7fd18a', .4, 0, { emissive: '#39ff70', emissiveIntensity: 2 }); uno.add(box(2, 1.2, 1, this.power, 60, 38, 1.6));
    uno.position.set(45, 14, 4.8); add(uno);

    // breadboard with the button, power supply
    const holes = canvasTexture(1024, 688, (c, w, h) => {
      c.fillStyle = '#f5f3ec'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#dedbd1'; c.fillRect(0, h / 2 - 14, w, 28);
      c.fillStyle = '#c4413a'; c.fillRect(30, 22, w - 60, 4); c.fillRect(30, h - 100, w - 60, 4); c.fillStyle = '#2f69ad'; c.fillRect(30, 96, w - 60, 4); c.fillRect(30, h - 26, w - 60, 4);
      c.fillStyle = '#4b4f50';
      for (let i = 0; i < 30; i++) for (const y of [44, 72, 140, 172, 204, 236, 268, 420, 452, 484, 516, 548, 614, 642]) c.fillRect(44 + i * 32, y, 9, 9);
    });
    const bb = softBox(82, 54, 8.5, 1.5, M.white, 158, 40, 4.3), face = new THREE.Mesh(new THREE.PlaneGeometry(80, 52), mat('#ffffff', .7, 0, { map: holes }));
    face.position.set(158, 40, 8.62); add(bb, face);
    add(box(12, 12, 4, M.chip, 146, 34, 8.6), rod(5.2, 4, M.red, 152, 40, 12.6, 'z', 4.7));
    add(softBox(60, 30, 26, 4, M.psu, 240, 29, 13));
    const pl = label('5V  3A', 30, 12, { fg: '#e8e6de', px: 60 }); pl.position.set(240, 29, 26.1); pl.rotation.z = Math.PI; add(pl);

    // wires, tidy along the back panel
    const servoWires = ['#8a5a34', '#c4413a', '#e08a36'], sensor = ['#c4413a', '#2b2d2f', '#d9b23f'];
    add(...loom([[104, 47, 233], [104, 22, 216], [84, 10, 185], [78, 9, 80], [80, 12, 24], [86, 17, 16]], servoWires),
      ...loom([[134, 12, 216], [122, 9, 170], [100, 9, 90], [92, 11, 28], [94, 17, 16]], servoWires),
      ...loom([[178, 60, 103], [186, 34, 84], [150, 10, 62], [112, 10, 34], [102, 17, 16]], servoWires),
      ...loom([[100, 65, 244], [88, 32, 226], [68, 10, 175], [64, 9, 70], [66, 34, 26], [68, 64, 16]], sensor),
      ...loom([[195, 60, 250], [206, 40, 242], [203, 10, 195], [206, 9, 60], [150, 9, 30], [108, 17, 16]], ['#c4413a', '#2b2d2f', '#5f83ac', '#5f937a', '#d9b23f']),
      ...loom([[214, 44, 13], [206, 52, 10], [196, 44, 10]], ['#c4413a', '#2b2d2f']));
    for (const a of [36, 72, 108, 144]) {
      const p = r => [CX + r * Math.cos(a * D), CY + r * Math.sin(a * D)], [x, y] = p(178), [bx, by] = p(170), e = 70 + (a - 36) / 36 * 8;
      add(...loom([[x, y, 88.8], [...p(186), 80], [bx + 6 * Math.sin(a * D), by, 40], [...p(176), 6], [...p(150).map((v, i) => i ? Math.min(v + 26, 244) : v), 1.6], [a > 90 ? 22 : 300, a > 90 ? 160 : 170, 1.6], [a > 90 ? 26 : 280, 84, 1.6], [e + 14, 78, 3], [e, 64, 16]], sensor));
    }
    this.webcam = [cam, wire([[CX + 6, 184, 240], [CX + 8, 214, 236], [CX + 14, 246, 214], [CX + 13, 245, 120], [CX + 14, 246, 20], [CX + 24, 256, -3], [300, 262, -4], [430, 150, -4]], '#2b2d2f', 1.8)];
    add(this.webcam[1], wire([[40, 51.5, 13], [20, 52, 13], [-20, 60, -2], [-110, 90, -4]], '#2b2d2f', 2.2), wire([[270, 29, 12], [300, 24, 8], [345, 20, -2], [430, 18, -4]], '#2b2d2f', 2.2));

    this.capG = capGeometry();
    this.stack = new THREE.Group(); add(this.stack);
    this.transparent(true);
  }

  cup() {
    const g = new THREE.LatheGeometry([[0, 0], [32.5, 0], [35, 79], [36, 79.4], [36, 81], [34.2, 81], [33.8, 79], [31.4, 1.6], [0, 1.6]].map(p => new THREE.Vector2(...p)), 80);
    g.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(g, mat('#fff', .12, 0, { transparent: true, opacity: .34, side: THREE.DoubleSide, depthWrite: false }));
    m.renderOrder = 2;
    return m;
  }

  transparent(on) {
    this.isClear = on;
    for (const m of this.see) { m.opacity = on ? .3 : 1; m.depthWrite = !on; }
  }

  // ---------------------------------------------------------------- state
  colourOf(label, seen) { return label === 'X' && seen ? seen : CAP_COLOURS[label] ?? CAP_COLOURS.unknown; }

  newCap(label, seen) {
    const m = new THREE.Mesh(this.capG, mat(this.colourOf(label, seen), .42, 0, { transparent: true }));
    m.castShadow = m.receiveShadow = true;
    m.rotation.z = Math.random() * 6;
    return m;
  }

  // Put everything in place at once. counts = caps per cup, waiting = list of labels in the tube (null = not known yet)
  reset({ counts = {}, waiting = [], mirrored = false, chute = 'G' }) {
    this.angles = mirrored ? { R: 144, G: 108, X: 72, B: 36 } : { R: 36, G: 72, X: 108, B: 144 };
    this.waiting = []; this.moving = []; this.riding = null; this.delivered = null;   // steps still waiting are abandoned on purpose
    this.current?.removeFromParent(); this.current = null;
    this.servo = { slider: { pos: 0, to: 0, rate: 330 }, gate: { pos: 0, to: 0, rate: 330 }, chute: { pos: this.angles[chute], to: this.angles[chute], rate: 250 } };
    for (const [c, a] of Object.entries(this.angles)) {
      const s = this.seat[a];
      s.cup.material.color.set(COLOURS[c]); s.ir.userData.set(false);
      s.caps.forEach(o => o.removeFromParent()); s.caps = [];
      for (let i = 0; i < (counts[c] ?? 0); i++) { const o = this.newCap(c); this.place(o, this.slot(a)); s.caps.push(o); this.root.add(o); }
    }
    this.boxIR.userData.set(false); this.scan(false);
    this.load(waiting);
  }

  load(waiting) {
    this.stack.clear();
    waiting.slice(0, 10).forEach((c, i) => { const o = this.newCap(c); o.position.set(TX, CY, DECK + i * (CAP_H + .15)); this.stack.add(o); });
  }

  slot(a) {                                           // resting place of the next cap in the cup at angle a
    const n = this.seat[a].caps.length, layer = Math.floor(n / 2), t = layer * 1.45 + (n % 2) * Math.PI + a, r = 15.2;
    const p = this.seat[a].cup.position;
    const tilt = new THREE.Vector3(Math.sin(n * 2.4) * .09, Math.cos(n * 1.7) * .09, 1).normalize();
    return { pos: new THREE.Vector3(p.x + r * Math.cos(t), p.y + r * Math.sin(t), 2.4 + layer * 14.6), quat: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tilt) };
  }
  place(o, s) { o.position.copy(s.pos); o.quaternion.copy(s.quat); }

  // ---------------------------------------------------------------- steps. The speeds match synthetix.ino.
  wait(ms) { return this.fast ? Promise.resolve() : new Promise(done => this.waiting.push({ left: ms, done })); }
  until(test) { return this.fast ? Promise.resolve() : new Promise(done => this.waiting.push({ test, done })); }
  turn(name, to, rate) {
    const s = this.servo[name];
    s.to = to; s.rate = rate;
    if (this.fast) s.pos = to;
    return this.until(() => s.pos === s.to);
  }

  async feed() {
    let cap = this.stack.children[0];
    if (cap) this.stack.remove(cap); else { cap = this.newCap(null); cap.position.set(TX, CY, DECK); }
    this.root.add(cap);
    this.current = cap;
    this.riding = cap;
    await this.turn('slider', 180, 330);
    this.riding = null;
    this.moving.push({ cap, kind: 'fall', v: 0, to: REST + .2, dx: CX });
    await this.until(() => !this.moving.some(m => m.cap === cap));
    if (this.current === cap) this.boxIR.userData.set(true);
    await this.wait(120);
    await this.turn('slider', 0, 330);
  }

  scan(on) { this.scanning = on; }

  noCap() {                                           // the machine reported that nothing arrived
    this.boxIR.userData.set(false);
    if (this.current) this.moving.push({ cap: this.current, kind: 'fade', t: 0 });
    this.current = null;
  }

  decide(label, seen) { this.current?.material.color.set(this.colourOf(label, seen)); }

  async sort(label) {
    const a = this.angles[label], cap = this.current ?? this.newCap(label), seat = this.seat[a];
    if (!this.current) { cap.position.set(CX, CY, REST + .2); this.root.add(cap); }
    await this.turn('chute', a, 250);
    await this.wait(200);
    this.turn('gate', 90, 640);
    this.boxIR.userData.set(false);
    this.current = null;
    const target = this.slot(a);
    seat.caps.push(cap);
    if (this.fast) this.place(cap, target);
    else this.moving.push({ cap, kind: 'drop', a: a * D, v: 0, to: REST + .2, target });
    await this.until(() => !this.moving.some(m => m.cap === cap));
    this.delivered = { cap, seat };
  }

  // The bin sensor's answer. Only this confirms the cap.
  async result(ok) {
    const { cap, seat } = this.delivered ?? {};
    if (ok && seat) { seat.ir.userData.set(true); this.wait(900).then(() => seat.ir.userData.set(false)); }
    if (!ok && cap) { seat.caps = seat.caps.filter(o => o !== cap); this.moving.push({ cap, kind: 'fade', t: 0 }); }
    this.delivered = null;
    await this.turn('gate', 0, 330);
  }

  // ---------------------------------------------------------------- motion
  step(dt) {
    for (const s of Object.values(this.servo)) {
      const d = s.to - s.pos, m = s.rate * dt;
      s.pos = Math.abs(d) <= m ? s.to : s.pos + Math.sign(d) * m;
    }
    const push = 20 * (1 - Math.cos(this.servo.slider.pos * D));
    this.slider.position.x = push;
    this.crank.rotation.z = -this.servo.slider.pos * D;
    this.gate.rotation.y = this.servo.gate.pos * D;
    this.chute.rotation.z = (this.servo.chute.pos - 90) * D;
    if (this.riding) this.riding.position.x = Math.max(TX, 120 + push);

    // the caps in the tube rest on the slider, then drop to the deck when it is back
    const base = push > 1 || this.riding ? SLIDER_TOP + CAP_H - 12 + .15 : DECK;
    this.stack.children.forEach((o, i) => { const z = base + i * (CAP_H + .15); o.position.z = o.position.z > z ? Math.max(z, o.position.z - 160 * dt) : z; });

    // falling caps run at 45 % of real time, so the eye can follow them
    const t = dt * .45, g = 9810;
    this.moving = this.moving.filter(m => {
      const p = m.cap.position;
      if (m.kind === 'fade') {
        m.t += dt; m.cap.material.opacity = Math.max(0, 1 - m.t / .7);
        if (m.t > .7) { m.cap.removeFromParent(); return false; }
        return true;
      }
      if (m.kind === 'fall') {
        m.v += g * t; p.z -= m.v * t; p.x += (m.dx - p.x) * Math.min(1, dt * 14);
        if (p.z <= m.to) { p.z = m.to; return false; }
        return true;
      }
      const dir = [Math.cos(m.a), Math.sin(m.a)], up = new THREE.Vector3(Math.sin(25 * D) * dir[0], Math.sin(25 * D) * dir[1], Math.cos(25 * D));
      m.lie ??= new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
      if (m.kind === 'drop') {
        m.v += g * t; p.z -= m.v * t;
        if (p.z < floorZ(0) + 26) m.cap.quaternion.slerp(m.lie, Math.min(1, dt * 16));
        if (p.z <= floorZ(0) + 1) { m.kind = 'slide'; m.u = 0; m.v = 120; }
      } else if (m.kind === 'slide') {
        m.v += 1900 * t; m.u += m.v * Math.cos(25 * D) * t;
        p.set(CX + m.u * dir[0], CY + m.u * dir[1], floorZ(m.u) + .6);
        m.cap.quaternion.slerp(m.lie, Math.min(1, dt * 20));
        if (m.u >= CHUTE_END) Object.assign(m, { kind: 'air', from: p.clone(), q: m.cap.quaternion.clone(), z: p.z, vz: -m.v * Math.sin(25 * D), hops: 0 });
      } else {
        m.vz -= g * t; p.z += m.vz * t;
        const k = Math.min(1, Math.max(0, (m.z - p.z) / Math.max(1, m.z - m.target.pos.z)));
        m.k = Math.max(m.k ?? 0, k);
        p.x = m.from.x + (m.target.pos.x - m.from.x) * m.k; p.y = m.from.y + (m.target.pos.y - m.from.y) * m.k;
        m.cap.quaternion.slerpQuaternions(m.q, m.target.quat, m.k);
        if (p.z <= m.target.pos.z) {
          p.z = m.target.pos.z;
          if (++m.hops > 2) { this.place(m.cap, m.target); return false; }
          m.vz = -m.vz * .25;
        }
      }
      return true;
    });

    const on = this.scanning ? 1 : 0;
    this.scanLevel = (this.scanLevel ?? 0) + (on - (this.scanLevel ?? 0)) * Math.min(1, dt * 12);
    this.scanLed.emissiveIntensity = .4 + 5 * this.scanLevel; this.boxLight.intensity = 1500 * this.scanLevel; this.camLed.emissiveIntensity = .3 + 5 * this.scanLevel;

    for (const w of [...this.waiting]) {
      if (w.test ? w.test() : (w.left -= dt * 1000) <= 0) { this.waiting.splice(this.waiting.indexOf(w), 1); w.done(); }
    }
  }

  // ---------------------------------------------------------------- camera and drawing
  view(name, now) {
    const v = { all: [[-345, 850, 480], [150, 90, 180]], box: [[20, 250, 320], [150, 62, 236]], chute: [[-75, 560, 350], [158, 108, 112]], top: [[150, 330, 760], [160, 100, 90]] }[name];
    this.current_view = name;
    this.goal = { pos: new THREE.Vector3(...v[0]), at: new THREE.Vector3(...v[1]) };
    this.fit();
    if (now) { this.camera.position.copy(this.goal.pos); this.controls.target.copy(this.goal.at); this.goal = null; }
  }
  fit() {                                             // step back on narrow screens so nothing is cut off
    if (!this.goal) return;
    const k = Math.max(1, .98 / (this.camera.aspect || 1));
    this.goal.pos.sub(this.goal.at).multiplyScalar(k).add(this.goal.at);
  }
  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (!this.sized) { this.sized = true; this.view('all', true); }
  }

  frame(now) {
    const real = (now - this.last) / 1000, dt = Math.min(.05, real);
    this.last = now;
    // slow laptop: draw fewer pixels first, then switch the shadows off
    this.slow = (this.slow ?? 0) * .97 + (real > .034 && real < .5 ? 1 : 0) * .03;
    if (this.slow > .7 && now - (this.lowered ?? 3000) > 4000) {
      this.lowered = now; this.slow = 0;
      if (this.ratio > 1) { this.ratio = 1; this.resize(); }
      else if (this.sun.castShadow) this.sun.castShadow = false;
    }
    for (let left = Math.min(real, .5); left > 0; left -= .02) this.step(Math.min(.02, left));
    if (this.goal) {
      const k = 1 - Math.exp(-dt * 4.5);
      this.camera.position.lerp(this.goal.pos, k); this.controls.target.lerp(this.goal.at, k);
      if (this.camera.position.distanceTo(this.goal.pos) < .5) this.goal = null;
    }
    this.controls.update();
    this.renderer.setViewport(0, 0, this.canvas.parentElement.clientWidth, this.canvas.parentElement.clientHeight);
    this.renderer.render(this.scene, this.camera);
    if (this.inset) this.drawInset();
  }

  drawInset() {                                       // the webcam's own view, drawn in the frame the page reserves for it
    const c = this.canvas.getBoundingClientRect(), r = this.inset.getBoundingClientRect(), R = this.renderer;
    if (!r.width) return;
    const x = r.left - c.left, y = c.bottom - r.bottom;
    this.eye.aspect = r.width / r.height; this.eye.updateProjectionMatrix();
    R.setScissorTest(true); R.setScissor(x, y, r.width, r.height); R.setViewport(x, y, r.width, r.height);
    R.setClearColor('#25383A', 1); R.clear();
    R.shadowMap.autoUpdate = false;
    R.render(this.scene, this.eye);
    R.shadowMap.autoUpdate = true;
    R.setClearColor('#000000', 0); R.setScissorTest(false);
  }
}
