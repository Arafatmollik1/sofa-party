import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { rng } from '../../tv/kit/math';

export const C = {
  cream: [0xf7e8c8, 0xf0deb8, 0xe9d3a8, 0xf9efd8, 0xf3e2c0],
  teal: 0x17a398,
  tealDark: 0x0f7f78,
  tomato: 0xee5a36,
  gold: 0xffc21f,
  wood: 0xc98745,
  woodDark: 0x9a5f2c,
  leaf: 0x4fae46,
  leafDark: 0x3a9140,
  leafLight: 0x6cc653,
  milk: 0xfff8e6,
  stem: 0x8a5a33,
};
export interface Put {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  s?: number;
  /** Darkens towards the floor, like soft contact shade. */ ao?: number;
}
const M = new THREE.Object3D(),
  V = new THREE.Vector3(),
  K = new THREE.Color();

/** Collects coloured pieces into one mesh, so a whole castle is one draw call. */
export class Batch {
  private g: THREE.BufferGeometry[] = [];
  add(src: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, o: Put = {}) {
    const g = src.index ? src.toNonIndexed() : src.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.clearGroups();
    M.position.set(x, y, z);
    M.rotation.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0);
    const s = o.s ?? 1;
    M.scale.set((o.sx ?? 1) * s, (o.sy ?? 1) * s, (o.sz ?? 1) * s);
    M.updateMatrix();
    g.applyMatrix4(M.matrix);
    const p = g.attributes.position!,
      c = new Float32Array(p.count * 3),
      ao = o.ao ?? 0;
    K.set(color);
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i);
      const k = ao ? 1 - ao * (1 - Math.min(1, Math.max(0, V.y / 0.7))) : 1;
      c[i * 3] = K.r * k;
      c[i * 3 + 1] = K.g * k;
      c[i * 3 + 2] = K.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.g.push(g);
    return this;
  }
  geometry() {
    const g = mergeGeometries(this.g)!;
    for (const x of this.g) x.dispose();
    this.g = [];
    return g;
  }
  mesh(mat: THREE.Material, cast = true) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    return m;
  }
}
export const toy = (roughness = 0.55) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness });
export const box = (w: number, h: number, d: number, r = 0.06, seg = 1) => new RoundedBoxGeometry(w, h, d, seg, r);
export const cyl = (a: number, b: number, h: number, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
export const ball = (r: number, n = 14) => new THREE.SphereGeometry(r, n, Math.max(6, Math.round(n * 0.7)));
export const lathe = (pts: [number, number][], n = 28) =>
  new THREE.LatheGeometry(
    pts.map(([x, y]) => new THREE.Vector2(x, y)),
    n,
  );
export const flat = (pts: [number, number][], depth = 0.06, bevel = 0.02) =>
  new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), {
    depth,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 2,
  });

export function canvas(w: number, h: number, paint: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const e = document.createElement('canvas');
  e.width = w;
  e.height = h;
  paint(e.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(e);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export const hex = (c: number, k = 1) => {
  K.set(c);
  const f = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const s = K.getHex();
  return `rgb(${f((((s >> 16) & 255) / 255) * k)},${f((((s >> 8) & 255) / 255) * k)},${f(((s & 255) / 255) * k)})`;
};

/** A paving stone with a light top edge and a shaded lower edge. */
export function slab(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, r = 9) {
  c.fillStyle = 'rgba(96,66,30,.28)';
  c.beginPath();
  c.roundRect(x + 1, y + 4, w, h, r);
  c.fill();
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,.42)';
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(x + r, y + 2);
  c.lineTo(x + w - r, y + 2);
  c.stroke();
}
/** One stone of a round pavement. Angles in radians. */
export function wedge(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  color: string,
  seam = 3,
) {
  const g0 = seam / Math.max(r0, 20),
    g1 = seam / r1;
  c.fillStyle = color;
  c.beginPath();
  c.arc(cx, cy, r1 - seam, a0 + g1, a1 - g1);
  c.arc(cx, cy, r0 + seam, a1 - g0, a0 + g0, true);
  c.closePath();
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,.3)';
  c.lineWidth = 2.5;
  c.stroke();
}
export function crownGeometry() {
  const gold = new Batch(),
    N = 72,
    R = 0.46,
    pos: number[] = [],
    idx: number[] = [];
  const tri = (a: number) => Math.abs((((((a / (Math.PI * 2)) * 6) % 1) + 1) % 1) - 0.5) * 2; // 1 on a tip, 0 in a valley
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * Math.PI * 2,
      t = tri(a) ** 1.25,
      y = 0.25 + t * 0.32,
      o = 0.05 + t * 0.03;
    for (const [r, h] of [
      [R, 0],
      [R + o, y],
      [R + o - 0.1, y],
      [R - 0.09, 0],
    ] as const)
      pos.push(Math.cos(a) * r, h, Math.sin(a) * r);
  }
  for (let i = 0; i < N; i++)
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k,
        b = i * 4 + ((k + 1) % 4),
        c = a + 4,
        d = b + 4;
      idx.push(a, c, b, b, c, d);
    }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shell.setIndex(idx);
  const flatShell = shell.toNonIndexed();
  flatShell.computeVertexNormals();
  gold.add(flatShell, 0xffffff);
  const hoop = new THREE.TorusGeometry(R + 0.005, 0.055, 8, 40);
  gold
    .add(hoop, 0xffffff, 0, 0.03, 0, { rx: Math.PI / 2 })
    .add(hoop, 0xffffff, 0, 0.21, 0, { rx: Math.PI / 2, s: 1.03 });
  const red = new Batch();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2,
      m = a + Math.PI / 6;
    gold.add(ball(0.095, 12), 0xffffff, Math.cos(a) * 0.5, 0.62, Math.sin(a) * 0.5);
    red.add(ball(0.085, 10), 0xffffff, Math.cos(a) * 0.5, 0.125, Math.sin(a) * 0.5, { sy: 1.1 });
    red.add(ball(0.045, 8), 0xffffff, Math.cos(m) * 0.48, 0.12, Math.sin(m) * 0.48);
  }
  red.add(new THREE.SphereGeometry(0.39, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xffffff, 0, 0.05, 0, { sy: 0.52 });
  return { gold: gold.geometry(), red: red.geometry() };
}
/** Trees and bushes, used around the castle. */
export function tree(b: Batch, x: number, z: number, s: number, seed: number) {
  const r = rng(seed),
    g = [C.leaf, C.leafLight, C.leafDark];
  b.add(cyl(0.13, 0.2, 0.9, 8), C.stem, x, 0.45 * s, z, { s, ao: 0.3 });
  const blob = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < 4; i++) {
    const a = i * 2.1 + r() * 2,
      q = i ? 0.42 : 0;
    b.add(
      blob,
      g[(r() * 3) | 0]!,
      x + Math.cos(a) * q * s,
      (1.35 + (i === 3 ? 0.62 : r() * 0.3)) * s,
      z + Math.sin(a) * q * s,
      { s: s * (i ? 0.55 : 0.78), ry: r() * 6 },
    );
  }
}
