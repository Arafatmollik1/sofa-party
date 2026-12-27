import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
const C = new THREE.Color();
/** Gathers coloured parts into one geometry, so a whole prop is one draw call. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];
  add(
    g: THREE.BufferGeometry,
    color: number | ((x: number, y: number, z: number) => number),
    at: [number, number, number] = [0, 0, 0],
    rot: [number, number, number] = [0, 0, 0],
    scale: [number, number, number] | number = 1,
    flat = false,
  ) {
    let n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    const p0 = n.getAttribute('position'),
      col = new Float32Array(p0.count * 3);
    for (let i = 0; i < p0.count; i += 3) {
      const x = (p0.getX(i) + p0.getX(i + 1) + p0.getX(i + 2)) / 3,
        y = (p0.getY(i) + p0.getY(i + 1) + p0.getY(i + 2)) / 3,
        z = (p0.getZ(i) + p0.getZ(i + 1) + p0.getZ(i + 2)) / 3;
      C.set(typeof color === 'number' ? color : color(x, y, z));
      for (let k = 0; k < 3; k++) C.toArray(col, (i + k) * 3);
    }
    n.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k);
    const s = typeof scale === 'number' ? ([scale, scale, scale] as const) : scale;
    n.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(...at),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
        new THREE.Vector3(...s),
      ),
    );
    if (flat) n.computeVertexNormals();
    this.parts.push(n);
    return this;
  }
  build() {
    const g = mergeGeometries(this.parts)!;
    for (const p of this.parts) p.dispose();
    this.parts = [];
    return g;
  }
}
const stripes = (n: number, a: number, b: number) => (x: number, y: number) =>
  Math.floor(((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * n) % 2 ? a : b;

/** Plump penguin, feet at the origin, faces +Z, about 1.6 tall. The bumper wears a striped tube. */
export function penguin(tube: boolean) {
  const k = new Kit(),
    navy = 0x27406f,
    body = [
      [0, 0.06],
      [0.42, 0.08],
      [0.62, 0.32],
      [0.64, 0.6],
      [0.54, 0.95],
      [0.42, 1.25],
      [0.26, 1.5],
      [0, 1.58],
    ].map(([x, y]) => new THREE.Vector2(x, y));
  k.add(new THREE.LatheGeometry(new THREE.SplineCurve(body).getPoints(22), 28), navy);
  k.add(new THREE.SphereGeometry(0.5, 22, 16), 0xfdfcf4, [0, 0.52, 0.2], [0, 0, 0], [1, 0.95, 0.98])
    .add(new THREE.SphereGeometry(0.2, 16, 12), 0xfdfcf4, [-0.15, 1.16, 0.25], [0, 0, 0], [1, 1.15, 0.8])
    .add(new THREE.SphereGeometry(0.2, 16, 12), 0xfdfcf4, [0.15, 1.16, 0.25], [0, 0, 0], [1, 1.15, 0.8]);
  k.add(new THREE.ConeGeometry(0.12, 0.34, 14), 0xff9d2e, [0, 1.06, 0.56], [Math.PI / 2, 0, 0], [1.25, 1, 0.8]);
  for (const s of [-1, 1])
    k.add(new THREE.SphereGeometry(0.062, 12, 10), 0x1d1530, [0.15 * s, 1.21, 0.405])
      .add(new THREE.SphereGeometry(0.022, 8, 6), 0xffffff, [0.15 * s + 0.02, 1.235, 0.46])
      .add(new THREE.SphereGeometry(0.2, 14, 8), 0xff9d2e, [0.25 * s, 0.05, 0.22], [0, 0, 0], [1, 0.34, 1.35])
      .add(new THREE.SphereGeometry(0.26, 14, 10), navy, [0.64 * s, 0.74, 0], [0, 0, 0.55 * s], [0.36, 1.35, 0.75]);
  if (tube)
    k.add(
      new THREE.TorusGeometry(0.7, 0.23, 16, 48),
      stripes(12, 0xf0483e, 0xfffaf0),
      [0, 0.5, 0],
      [Math.PI / 2, 0, 0],
    );
  return k.build();
}
export function swimRing(color: number) {
  return new Kit()
    .add(new THREE.TorusGeometry(0.6, 0.2, 14, 40), stripes(10, color, 0xffffff), [0, 0, 0], [Math.PI / 2, 0, 0])
    .build();
}
export function scarf(color: number) {
  const dark = C.set(color).multiplyScalar(0.58).getHex(),
    k = new Kit();
  k.add(
    new THREE.TorusGeometry(0.43, 0.1, 12, 40),
    stripes(20, dark, 0xffffff),
    [0, 0.5, 0],
    [Math.PI / 2, 0, 0],
    [1, 1, 1.15],
  );
  return k.add(new THREE.SphereGeometry(0.12, 12, 10), dark, [0.3, 0.48, 0.4]).build();
}
export function scarfTail(color: number) {
  const dark = C.set(color).multiplyScalar(0.58).getHex(),
    k = new Kit();
  for (let i = 0; i < 5; i++)
    k.add(new THREE.BoxGeometry(0.19 + i * 0.008, 0.095, 0.07), i % 2 ? 0xffffff : dark, [0, -0.045 - i * 0.094, 0]);
  return k.build();
}

function berg(rand: () => number, w: number, h: number) {
  const g = new THREE.CylinderGeometry(w * 0.32, w, h, 7, 3),
    p = g.getAttribute('position'),
    seen = new Map<string, [number, number, number]>();
  for (let i = 0; i < p.count; i++) {
    const id = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`;
    let j = seen.get(id);
    if (!j) seen.set(id, (j = [(rand() - 0.5) * w * 0.45, (rand() - 0.5) * h * 0.22, (rand() - 0.5) * w * 0.45]));
    p.setXYZ(i, p.getX(i) + j[0], p.getY(i) + j[1], p.getZ(i) + j[2]);
  }
  return g;
}
const ice = (h: number) => (_x: number, y: number) => (y > h * 0.22 ? 0xffffff : y > -h * 0.12 ? 0xd3f1f8 : 0x93d8ea);
export function iceberg(rand: () => number, w: number, h: number) {
  const k = new Kit();
  k.add(berg(rand, w, h), ice(h), [0, h * 0.28, 0], [0, 0, 0], 1, true);
  k.add(berg(rand, w * 0.6, h * 0.55), ice(h * 0.55), [w * 0.75, h * 0.1, w * 0.2], [0, 1, 0], 1, true);
  k.add(
    new THREE.CylinderGeometry(w * 1.5, w * 1.35, 0.3, 9),
    0xe4f7fb,
    [w * 0.2, -0.38, 0],
    [0, 0.3, 0],
    [1, 1, 0.85],
    true,
  );
  return k.build();
}
const islet = (k: Kit, r: number) =>
  k
    .add(new THREE.CylinderGeometry(r, r * 1.15, 0.9, 9), 0x8a8fa6, [0, -0.35, 0], [0, 0.2, 0], 1, true)
    .add(new THREE.CylinderGeometry(r * 0.86, r * 1.02, 0.35, 9), 0xffffff, [0, 0.2, 0], [0, 0.5, 0], 1, true);
export function lighthouse() {
  const k = new Kit();
  islet(k, 1.9);
  const at = (y: number) => 0.92 - y * 0.085;
  for (let i = 0; i < 5; i++)
    k.add(new THREE.CylinderGeometry(at(i + 1), at(i), 1, 26), i % 2 ? 0xfffaf0 : 0xee4540, [0, 0.85 + i, 0]);
  k.add(new THREE.CylinderGeometry(0.82, 0.74, 0.16, 26), 0x3d3358, [0, 5.42, 0])
    .add(new THREE.CylinderGeometry(0.42, 0.42, 0.72, 18), 0xffe27a, [0, 5.85, 0])
    .add(new THREE.ConeGeometry(0.66, 0.62, 26), 0xee4540, [0, 6.5, 0])
    .add(new THREE.SphereGeometry(0.1, 10, 8), 0xfffaf0, [0, 6.86, 0]);
  for (let i = 0; i < 8; i++)
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), 0x3d3358, [
      Math.cos(i * 0.785) * 0.77,
      5.62,
      Math.sin(i * 0.785) * 0.77,
    ]);
  k.add(new THREE.TorusGeometry(0.77, 0.03, 6, 26), 0x3d3358, [0, 5.77, 0], [Math.PI / 2, 0, 0]);
  return k
    .add(new THREE.BoxGeometry(0.44, 0.74, 0.2), 0x3d3358, [0, 0.72, 0.84])
    .add(new THREE.BoxGeometry(0.24, 0.32, 0.16), 0x3d3358, [0, 2.75, 0.7])
    .build();
}
export function hut() {
  const k = new Kit();
  islet(k, 2.1);
  k.add(new THREE.BoxGeometry(2, 1.3, 1.6), 0xc9423a, [0, 1, 0]);
  const s = new THREE.Shape([new THREE.Vector2(-1, 0), new THREE.Vector2(1, 0), new THREE.Vector2(0, 0.95)]);
  k.add(new THREE.ExtrudeGeometry(s, { depth: 1.6, bevelEnabled: false }), 0xc9423a, [0, 1.65, -0.8]);
  for (const d of [-1, 1])
    k.add(new THREE.BoxGeometry(1.62, 0.2, 2.05), 0xffffff, [0.55 * d, 2.18, 0], [0, 0, -0.76 * d]).add(
      new THREE.BoxGeometry(0.12, 1.3, 0.12),
      0xfffaf0,
      [0.98 * d, 1, 0.8],
    );
  k.add(new THREE.BoxGeometry(0.5, 0.86, 0.1), 0xfffaf0, [-0.42, 0.78, 0.82])
    .add(new THREE.BoxGeometry(0.36, 0.74, 0.1), 0x3f6fb0, [-0.42, 0.74, 0.85])
    .add(new THREE.BoxGeometry(0.62, 0.52, 0.1), 0xfffaf0, [0.42, 1.1, 0.81])
    .add(new THREE.BoxGeometry(0.46, 0.37, 0.1), 0xffdf78, [0.42, 1.1, 0.84]);
  k.add(new THREE.BoxGeometry(0.34, 0.8, 0.34), 0x8a8fa6, [0.58, 2.6, -0.3]).add(
    new THREE.BoxGeometry(0.44, 0.13, 0.44),
    0xffffff,
    [0.58, 3.03, -0.3],
  );
  for (let i = 0; i < 6; i++)
    k.add(new THREE.BoxGeometry(1, 0.1, 0.34), i % 2 ? 0xb98253 : 0xa87246, [-0.42, 0.28, 1.35 + i * 0.38]);
  for (const x of [-0.9, 0.06])
    for (const z of [2, 3.2]) k.add(new THREE.CylinderGeometry(0.08, 0.08, 1.5, 8), 0x7d5233, [x, -0.2, z]);
  return k.build();
}
export function buoy() {
  return new Kit()
    .add(new THREE.SphereGeometry(0.42, 18, 12), 0xee4540, [0, 0, 0], [0, 0, 0], [1, 0.8, 1])
    .add(new THREE.CylinderGeometry(0.36, 0.43, 0.16, 18), 0xfffaf0, [0, 0.08, 0])
    .add(new THREE.CylinderGeometry(0.06, 0.12, 0.75, 10), 0xee4540, [0, 0.62, 0])
    .add(new THREE.SphereGeometry(0.13, 12, 8), 0xffd23f, [0, 1.05, 0])
    .build();
}
export function cloud(rand: () => number) {
  const k = new Kit();
  for (let i = 0; i < 6; i++)
    k.add(
      new THREE.IcosahedronGeometry(1, 2),
      0xffffff,
      [(i - 2.5) * 1.15, rand() * 0.6 + (2.5 - Math.abs(i - 2.5)) * 0.35, (rand() - 0.5) * 0.8],
      [0, 0, 0],
      0.9 + rand() * 0.6,
    );
  return k.build();
}

/** Arrow lying on the ice: white edge, coloured inside. Its length changes without stretching the head. */
export class Arrow {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute;
  private len = -1;
  constructor(color: number) {
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(18 * 3), 3);
    g.setAttribute('position', this.pos);
    const col = new Float32Array(18 * 3);
    for (let i = 0; i < 18; i++) C.set(i < 9 ? 0xffffff : color).toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mesh = new THREE.Mesh(
      g,
      new THREE.MeshBasicMaterial({
        vertexColors: true,
        side: THREE.DoubleSide,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 2;
  }
  set(len: number) {
    if (Math.abs(len - this.len) < 0.004) return;
    this.len = len;
    const p = this.pos,
      s = 0.62,
      e = s + len,
      tri = (i: number, y: number, w0: number, w1: number, hw: number, head: number, a: number, tip: number) => {
        p.setXYZ(i, -w0, y, a);
        p.setXYZ(i + 1, w0, y, a);
        p.setXYZ(i + 2, w1, y, head);
        p.setXYZ(i + 3, -w0, y, a);
        p.setXYZ(i + 4, w1, y, head);
        p.setXYZ(i + 5, -w1, y, head);
        p.setXYZ(i + 6, -hw, y, head);
        p.setXYZ(i + 7, hw, y, head);
        p.setXYZ(i + 8, 0, y, tip);
      };
    tri(0, 0.035, 0.18, 0.27, 0.72, e - 0.08, s - 0.09, e + 0.88);
    tri(9, 0.05, 0.1, 0.18, 0.52, e, s, e + 0.69);
    p.needsUpdate = true;
  }
}
