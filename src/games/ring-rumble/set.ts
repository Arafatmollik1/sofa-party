import * as THREE from 'three';
import { rng } from '../../tv/kit/math';
import type { RingSet } from './api';
import { Builder, canvasTex, roundRect, shape } from './build';
import { T, type Power } from './tune';

export const C = {
  hall: 0xf4ab3c,
  stand: 0xe08d33,
  stand2: 0xcf7a2b,
  pad: 0x17a398,
  padDark: 0x128a80,
  apron: 0xe2412f,
  apronDark: 0xb92f22,
  mat: 0xfff4d9,
  cream: 0xfff6e0,
  butter: 0xffc83d,
  gold: 0xffbe2e,
  red: 0xee4b3a,
  blue: 0x2f74e6,
  plum: 0x5e3b85,
  steel: 0xcfd9e8,
  ink: 0x2b1740,
};
/** Floor paint per round: soft disc, strong line. */
const PAINT = [
  ['#F9B9A0', '#EE4B3A'],
  ['#A9D3F5', '#2F74E6'],
  ['#A8E0C6', '#17A398'],
] as const;
const FANS = [0xe02a31, 0x1f69f0, 0x2dbe5b, 0xff7ac6, 0x8a3df2, 0x35d6e8, 0xfff0cf, 0xf0603c, 0x17a398],
  ROPES = [
    [0.5, 0xee4b3a, 0.75],
    [0.95, 0xfff6e0, 1],
    [1.4, 0x2f74e6, 0.9],
  ] as const,
  SEG = 36,
  RAD = 6,
  ROPE_R = 0.06,
  Q = Math.PI / 2;
const starPts = (r: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const q = i % 2 ? r * 0.48 : r,
      a = (i / 10) * 6.2832;
    return [Math.sin(a) * q, Math.cos(a) * q] as [number, number];
  });
const BOLT: [number, number][] = [
  [0.12, 0.56],
  [-0.34, -0.08],
  [-0.05, -0.08],
  [-0.16, -0.56],
  [0.34, 0.14],
  [0.05, 0.14],
  [0.26, 0.56],
];
const HEART: [number, number][] = Array.from({ length: 40 }, (_, i) => {
  const t = (i / 40) * 6.2832;
  return [
    (16 * Math.sin(t) ** 3) / 32,
    (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2) / 32,
  ];
});
const cornerX = (k: number) => (k & 1 ? T.hw : -T.hw),
  cornerZ = (k: number) => (k & 2 ? T.hd : -T.hd);

/** Big soft glove. Fingers point along +Z. Cream, so an instance colour can tint it. */
export function gloveGeometry() {
  const b = new Builder();
  b.ball(0.2, C.cream, { p: [0, 0, 0.02], s: [1, 0.82, 0.95] })
    .cyl(0.13, 0.155, 0.11, C.cream, { p: [0, 0, -0.17], r: [Q, 0, 0] }, 16)
    .ball(0.085, C.cream, { p: [0.17, 0.05, 0.07], s: [0.9, 0.9, 1.35] });
  for (const x of [-0.115, 0, 0.115])
    b.ball(0.085, C.cream, { p: [x, -0.01, 0.19 - Math.abs(x) * 0.25], s: [0.86, 0.95, 1.4] });
  return b.geometry();
}
/** Champion's belt around the tummy. The plate is at +Z. */
export function beltGeometry() {
  return new Builder()
    .ring(0.465, 0.042, C.plum, { r: [Q, 0, 0], s: [1, 1, 2] })
    .cyl(0.15, 0.15, 0.05, C.gold, { p: [0, 0, 0.5], r: [Q, 0, 0] }, 24)
    .slab(shape(starPts(0.095)), 0.03, C.cream, { p: [0, 0, 0.545], r: [-Q, 0, 0] }, 0.008)
    .geometry();
}
function chair(b: Builder) {
  const f: [number, number, number][] = [
    [-0.23, 0, 0.04],
    [-0.23, 0, 0.5],
    [-0.23, 0, 0.88],
    [0, 0, 0.93],
    [0.23, 0, 0.88],
    [0.23, 0, 0.5],
    [0.23, 0, 0.04],
    [0, 0, -0.01],
  ];
  return b
    .tube(f, 0.035, C.steel, {}, true)
    .tube(
      f.map(([x, , z]) => [x * 0.8, 0.075, 0.08 + z * 0.82]),
      0.03,
      C.steel,
      {},
      true,
    )
    .box(0.43, 0.06, 0.4, C.red, { p: [0, 0.045, 0.64] }, 0.03)
    .box(0.43, 0.05, 0.2, C.red, { p: [0, 0.03, 0.2] }, 0.025);
}
/** Folded chair: hold it at the origin, it sticks out along +Z. */
export function chairGeometry() {
  return chair(new Builder()).geometry();
}
/** Bonus toys, about 1 m, centred on the origin and facing +Z. */
export function dropGeometry(kind: Power) {
  const b = new Builder(),
    up = [-Q, 0, 0] as [number, number, number];
  if (kind === 'strong') {
    b.cyl(0.07, 0.07, 1, C.steel, { r: [0, 0, Q] }, 14);
    for (const s of [-1, 1])
      b.cyl(0.36, 0.36, 0.17, C.plum, { p: [s * 0.29, 0, 0], r: [0, 0, Q] }, 26).cyl(
        0.25,
        0.25,
        0.13,
        C.butter,
        { p: [s * 0.44, 0, 0], r: [0, 0, Q] },
        22,
      );
  } else if (kind === 'speed')
    b.slab(shape(BOLT.map(([x, y]) => [x * 1.16, y * 1.1])), 0.16, C.ink, { p: [0, 0, 0.04], r: up }, 0.05).slab(
      shape(BOLT),
      0.22,
      0xffd11a,
      { p: [0, 0, 0.13], r: up },
      0.05,
    );
  else if (kind === 'heart')
    b.slab(shape(HEART), 0.34, 0xff3d63, { p: [0, 0, 0.17], r: up }, 0.09).ball(0.09, 0xffc4d2, {
      p: [-0.25, 0.23, 0.15],
      r: [0, 0, 0.6],
      s: [1, 0.6, 0.5],
    });
  else b.at({ p: [0.05, -0.52, 0], r: [-Q, 0, 0], s: 1.12 }, () => chair(b));
  return b.geometry();
}

function paintMat(w: number, h: number, round: number) {
  const [soft, line] = PAINT[(round - 1) % 3]!,
    k = 110;
  return canvasTex(Math.round(w * k), Math.round(h * k), c => {
    c.fillStyle = '#FFF4D9';
    c.fillRect(0, 0, w * k, h * k);
    c.translate((w * k) / 2, (h * k) / 2);
    c.lineJoin = 'round';
    c.strokeStyle = '#F1E2BF';
    c.lineWidth = 5;
    for (const x of [-3.6, 3.6]) {
      c.beginPath();
      c.moveTo(x * k, -h * k);
      c.lineTo(x * k, h * k);
      c.stroke();
    }
    c.strokeStyle = line;
    c.lineWidth = 0.13 * k;
    c.beginPath();
    c.roundRect((-T.hw + 0.02) * k, (-T.hd + 0.02) * k, (T.hw * 2 - 0.04) * k, (T.hd * 2 - 0.04) * k, 0.3 * k);
    c.stroke();
    c.beginPath();
    c.arc(0, 0, 2.75 * k, 0, 7);
    c.fillStyle = soft;
    c.fill();
    c.lineWidth = 0.17 * k;
    c.stroke();
    c.lineWidth = 0.06 * k;
    c.beginPath();
    c.arc(0, 0, 2.45 * k, 0, 7);
    c.stroke();
    c.beginPath();
    for (const [x, y] of starPts(2.05)) c.lineTo(x * k, -y * k);
    c.closePath();
    c.fillStyle = '#FFF9EA';
    c.fill();
    c.lineWidth = 0.13 * k;
    c.stroke();
    c.fillStyle = line;
    for (const s of [-1, 1])
      for (const z of [-1, 1]) {
        c.beginPath();
        for (const [x, y] of starPts(0.42)) c.lineTo((x + s * 5.3) * k, (z * 3 - y) * k);
        c.closePath();
        c.fill();
      }
  });
}

/** Three ropes along one side of the ring. They bend in straight lines from the posts to whoever leans on them. */
class Rope {
  private pos: THREE.BufferAttribute;
  private base: Float32Array;
  private give: Float32Array;
  private half: number;
  private ax: 0 | 2;
  private along: 0 | 2;
  private sign: number;
  private u = 0;
  private amp = 0;
  private v = 0;
  private held = false;
  private flat = true;
  constructor(scene: THREE.Scene, side: number, mat: THREE.Material) {
    const lr = side === 1 || side === 3;
    this.half = lr ? T.hd : T.hw;
    this.ax = lr ? 0 : 2;
    this.along = lr ? 2 : 0;
    this.sign = side === 0 || side === 3 ? -1 : 1;
    const at = this.sign * (lr ? T.hw : T.hd),
      rows = SEG + 1,
      n = ROPES.length * rows * RAD,
      p = new Float32Array(n * 3),
      q = new Float32Array(n * 3),
      col = new Float32Array(n * 3),
      ix: number[] = [],
      c = new THREE.Color();
    this.give = new Float32Array(n);
    let i = 0;
    for (const [y, color, give] of ROPES) {
      c.set(color);
      const o = i;
      for (let s = 0; s < rows; s++)
        for (let a = 0; a < RAD; a++) {
          const w = (a / RAD) * 6.2832,
            k = i * 3;
          p[k + this.along] = (s / SEG) * 2 * this.half - this.half;
          p[k + 1] = y + Math.sin(w) * ROPE_R;
          p[k + this.ax] = at + Math.cos(w) * ROPE_R;
          q[k + 1] = Math.sin(w);
          q[k + this.ax] = Math.cos(w);
          col[k] = c.r;
          col[k + 1] = c.g;
          col[k + 2] = c.b;
          this.give[i] = give;
          i++;
        }
      for (let s = 0; s < SEG; s++)
        for (let a = 0; a < RAD; a++) {
          const e = o + s * RAD + a,
            f = o + s * RAD + ((a + 1) % RAD);
          if (lr) ix.push(e, f, e + RAD, f, f + RAD, e + RAD);
          else ix.push(e, e + RAD, f, f, e + RAD, f + RAD);
        }
    }
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(p, 3).setUsage(THREE.DynamicDrawUsage);
    this.base = p.slice();
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(ix);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.frustumCulled = false;
    scene.add(m);
  }
  pull(u: number, depth: number) {
    this.u = Math.max(0.35 - this.half, Math.min(this.half - 0.35, u));
    this.amp = depth;
    this.v = 0;
    this.held = true;
  }
  twang(u: number, depth: number) {
    this.pull(u, depth);
    this.held = false;
  }
  move(dt: number) {
    if (this.held) this.held = false;
    else {
      if (!this.amp && !this.v) {
        if (this.flat) return;
      } else {
        let left = Math.min(dt, 0.05);
        while (left > 1e-5) {
          const s = Math.min(left, 1 / 240);
          this.v += (-560 * this.amp - 8 * this.v) * s;
          this.amp += this.v * s;
          left -= s;
        }
        if (Math.abs(this.amp) < 0.004 && Math.abs(this.v) < 0.08) this.amp = this.v = 0;
      }
    }
    const p = this.pos.array as Float32Array,
      b = this.base,
      L = this.half,
      u = this.u,
      k = this.sign * this.amp;
    for (let i = 0; i < this.give.length; i++) {
      const a = b[i * 3 + this.along]!;
      p[i * 3 + this.ax] = b[i * 3 + this.ax]! + k * this.give[i]! * (a < u ? (a + L) / (u + L) : (L - a) / (L - u));
    }
    this.pos.needsUpdate = true;
    this.flat = !this.amp;
  }
}

const SEATS = [1.2, -0.9, 3.2, -3].flatMap(z =>
  [-1, 1].map(s => ({ x: s * 9.85, y: T.floor + 0.42, z, ry: -s * 0.95 })),
);
export function buildSet(scene: THREE.Scene, round: number): RingSet {
  scene.background = new THREE.Color(C.hall);
  const F = T.floor,
    r = rng(23),
    b = new Builder(),
    w = T.hw * 2 + 1.1,
    d = T.hd * 2 + 1.1,
    ground = F - 0.08;
  const hall = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 70),
    new THREE.MeshStandardMaterial({ color: C.hall, roughness: 0.9 }),
  );
  hall.rotation.x = -Q;
  hall.position.set(0, ground, -8);
  hall.receiveShadow = true;
  scene.add(hall);
  // soft mats around the ring, with seams
  b.slab(roundRect(18.3, 14.4, 0.7), 0.1, C.pad, { p: [0, F - 0.1, 0] }, 0.03);
  for (const x of [-6, -2, 2, 6])
    for (const s of [-1, 1]) b.box(0.06, 0.012, 1.95, C.padDark, { p: [x, F + 0.002, s * 6.15] }, 0.003);
  for (const z of [-2.4, 2.4])
    for (const s of [-1, 1]) b.box(1.5, 0.012, 0.06, C.padDark, { p: [s * 8.3, F + 0.002, z] }, 0.003);
  b.slab(roundRect(w - 0.12, d - 0.12, 0.25), -F - 0.14, C.apron, { p: [0, F, 0] }, 0.02)
    .slab(roundRect(w, d, 0.3), 0.16, C.cream, { p: [0, -0.165, 0] }, 0.05)
    .box(w - 0.1, 0.13, d - 0.1, C.apronDark, { p: [0, F + 0.065, 0] }, 0.03);
  for (let i = -4; i <= 4; i++)
    b.slab(
      shape(starPts(i % 2 ? 0.2 : 0.29)),
      0.05,
      i % 2 ? C.butter : C.cream,
      { p: [i * 1.55, F + 0.5, d / 2 - 0.02], r: [-Q, 0, 0] },
      0.012,
    );
  for (let k = 0; k < 4; k++) {
    const x = cornerX(k),
      z = cornerZ(k),
      sx = Math.sign(x),
      sz = Math.sign(z),
      pad = k === 2 ? C.red : k === 1 ? C.blue : C.cream,
      ry = Math.atan2(-sx, -sz);
    b.cyl(0.17, 0.19, T.post - 0.06, C.steel, { p: [x, (T.post - 0.06) / 2, z] }, 20)
      .cyl(0.36, 0.33, 0.12, pad === C.cream ? C.butter : pad, { p: [x, T.post - 0.06, z] }, 28)
      .cyl(0.29, 0.29, 0.012, C.cream, { p: [x, T.post, z] }, 28);
    for (const [y] of ROPES) b.box(0.52, 0.33, 0.2, pad, { p: [x - sx * 0.2, y, z - sz * 0.2], r: [0, ry, 0] }, 0.09);
  }
  for (const s of [-1, 1])
    b.at({ p: [s * 8.05, F, -s * 5.6], r: [0, Math.atan2(s, -s), 0] }, () => {
      b.box(1.15, 0.66, 0.42, C.steel, { p: [0, 0.33, -0.3] }, 0.05)
        .box(1.15, 0.34, 0.42, C.steel, { p: [0, 0.17, 0.1] }, 0.05)
        .box(1, 0.03, 0.3, C.red, { p: [0, 0.665, -0.3] }, 0.012)
        .box(1, 0.03, 0.3, C.red, { p: [0, 0.345, 0.1] }, 0.012);
    });
  // timekeeper's table and bell
  b.at({ p: [10, ground, -6.4], r: [0, -0.35, 0] }, () => {
    b.box(1.7, 0.12, 0.9, C.cream, { p: [0, 0.72, 0] }, 0.05)
      .box(1.55, 0.66, 0.76, C.blue, { p: [0, 0.34, 0] }, 0.05)
      .cyl(0.05, 0.05, 0.5, C.plum, { p: [-0.05, 1, 0] }, 12)
      .lathe(
        [
          [0, 0.3],
          [0.1, 0.29],
          [0.2, 0.2],
          [0.26, 0.05],
          [0.36, -0.02],
          [0.34, -0.06],
          [0, -0.06],
        ],
        C.gold,
        { p: [-0.05, 1.24, 0.1], r: [1.1, 0, 0] },
        28,
      )
      .ball(0.09, C.red, { p: [0.55, 0.86, 0.1] })
      .cyl(0.03, 0.03, 0.4, C.plum, { p: [0.4, 0.82, 0.1], r: [0, 0, Q] }, 10);
  });
  for (const s of SEATS)
    b.cyl(0.4, 0.34, 0.46, C.cream, { p: [s.x, ground + 0.23, s.z] }, 22).cyl(
      0.46,
      0.46,
      0.15,
      C.red,
      { p: [s.x, F + 0.45, s.z] },
      26,
    );
  // stands and the fence with bunting
  for (let k = 1; k < 3; k++) {
    const h = k * 0.55,
      c = k % 2 ? C.stand : C.stand2;
    b.box(34, h, 1.3, c, { p: [0, ground + h / 2, -9.2 - k * 1.25] }, 0.05);
    for (const s of [-1, 1]) b.box(1.3, h, 11.6, c, { p: [s * (12.1 + k * 1.25), ground + h / 2, -3] }, 0.05);
  }
  const fence = (len: number) => {
    b.box(len, 0.13, 0.13, C.cream, { p: [0, 0.86, 0] }, 0.05).box(len, 0.1, 0.1, C.cream, { p: [0, 0.22, 0] }, 0.04);
    for (let x = -len / 2 + 0.1; x <= len / 2; x += (len - 0.2) / Math.round(len / 2.2))
      b.cyl(0.07, 0.07, 0.9, C.cream, { p: [x, 0.45, 0] }, 10);
    const n = Math.floor(len / 0.62);
    for (let i = 0; i < n; i++)
      b.slab(
        shape([
          [-0.2, 0],
          [0, -0.42],
          [0.2, 0],
        ]),
        0.03,
        [C.red, C.blue, C.butter, C.pad][i % 4]!,
        { p: [(i - (n - 1) / 2) * 0.62, 0.8, 0.1], r: [-Q, 0, 0] },
        0,
      );
  };
  b.at({ p: [0, ground, -8.2] }, () => fence(22.2));
  for (const s of [-1, 1]) b.at({ p: [s * 11.1, ground, -2.7], r: [0, -s * Q, 0] }, () => fence(11));
  scene.add(b.mesh(0.55));
  const mat = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.2, d - 0.2),
    new THREE.MeshStandardMaterial({ map: paintMat(w - 0.2, d - 0.2, round), roughness: 0.8 }),
  );
  mat.rotation.x = -Q;
  mat.position.y = 0.002;
  mat.receiveShadow = true;
  scene.add(mat);
  const rope = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }),
    ropes = [0, 1, 2, 3].map(k => new Rope(scene, k, rope));

  // the crowd: little blobs, white so that every one gets its own colour
  const fan = new Builder();
  fan.add(new THREE.SphereGeometry(0.42, 14, 10), 0xffffff, { p: [0, 0.52, 0], s: [1, 1.25, 0.92] });
  for (const s of [-1, 1])
    fan
      .add(new THREE.SphereGeometry(0.12, 8, 6), 0xffffff, { p: [s * 0.44, 0.78, 0.12] })
      .add(new THREE.SphereGeometry(0.055, 8, 6), C.ink, { p: [s * 0.13, 0.76, 0.35] });
  const spots: [number, number, number, number][] = [];
  for (let k = 0; k < 3; k++) {
    const y = ground + k * 0.55;
    for (let x = -14.6 + (k % 2) * 0.55; x < 14.8; x += 1.12)
      spots.push([x + (r() - 0.5) * 0.2, y, -9.2 - k * 1.25, (r() - 0.5) * 0.3 - x * 0.03]);
    for (const s of [-1, 1])
      for (let z = -7.6 + (k % 2) * 0.5; z < 2.4; z += 1.15)
        spots.push([s * (12.1 + k * 1.25), y, z + (r() - 0.5) * 0.2, -s * (1.15 + (r() - 0.5) * 0.3)]);
  }
  const crowd = new THREE.InstancedMesh(
      fan.geometry(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }),
      spots.length,
    ),
    O = new THREE.Object3D(),
    HALL = new THREE.Color(0xe39a3c),
    col = new THREE.Color(),
    phase = new Float32Array(spots.length),
    base = new Float32Array(spots.length);
  crowd.frustumCulled = false;
  let last = -1;
  spots.forEach(([x, y, z, ry], i) => {
    O.position.set(x, y, z);
    O.rotation.set(0, ry, 0);
    O.scale.setScalar(0.92 + r() * 0.22);
    O.updateMatrix();
    crowd.setMatrixAt(i, O.matrix);
    let c = (r() * FANS.length) | 0;
    if (c === last) c = (c + 1) % FANS.length;
    last = c;
    crowd.setColorAt(i, col.set(FANS[c]!).lerp(HALL, 0.5));
    phase[i] = r() * 6.28;
    base[i] = y;
  });
  crowd.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(crowd);

  let mood = 0;
  return {
    pull(side, u, depth) {
      ropes[side]!.pull(u, depth);
    },
    twang(side, u, depth) {
      ropes[side]!.twang(u, depth);
    },
    seat: k => SEATS[k & 7]!,
    cheer(v) {
      mood = Math.max(mood, Math.min(1, v));
    },
    move(t, dt) {
      for (const q of ropes) q.move(dt);
      mood = Math.max(0, mood - dt * 0.45);
      const m = crowd.instanceMatrix.array as Float32Array,
        hop = Math.min(1, mood * 1.6) * 0.55;
      for (let i = 0; i < phase.length; i++) {
        const f = phase[i]!;
        m[i * 16 + 13] =
          base[i]! + (Math.sin(t * 2.2 + f) + 1) * 0.025 + Math.abs(Math.sin(t * (6.5 + (i % 5) * 0.4) + f)) * hop;
      }
      crowd.instanceMatrix.needsUpdate = true;
    },
  };
}
