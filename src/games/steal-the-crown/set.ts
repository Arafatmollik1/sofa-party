import * as THREE from 'three';
import { rng } from '../../tv/kit/math';
import type { Arena, Door } from './arenas';
import { ball, Batch, box, C, canvas, cyl, flat, hex, lathe, slab, toy, tree, wedge } from './build';

const U = 100; // canvas pixels per metre of floor
export const DOOR_TONES = [0x7a5cf0, 0xff8f1f];
const EMBLEM: [number, number][] = [
  [-0.2, -0.14],
  [-0.24, 0.12],
  [-0.1, 0],
  [0, 0.18],
  [0.1, 0],
  [0.24, 0.12],
  [0.2, -0.14],
];
export interface SetPieces {
  armPivot: THREE.Object3D | null;
  crates: THREE.InstancedMesh | null;
  crownY: number;
  move(t: number, dt: number): void;
}

/* ---- floors ---- */
const pick = (r: () => number, a: number[], lo = 0.95, hi = 1.03) =>
  hex(a[(r() * a.length) | 0]!, lo + r() * (hi - lo));
function grass(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: () => number) {
  for (let i = 0; i * 125 < w; i++) {
    c.fillStyle = i % 2 ? '#86d05c' : '#79c651';
    c.fillRect(x + i * 125, y, Math.min(125, w - i * 125), h);
  }
  c.lineCap = 'round';
  for (let i = 0; i < (w * h) / 5200; i++) {
    const gx = x + r() * w,
      gy = y + r() * h;
    c.strokeStyle = r() > 0.5 ? 'rgba(48,128,52,.38)' : 'rgba(190,240,130,.5)';
    c.lineWidth = 4;
    for (const k of [-6, 0, 6]) {
      c.beginPath();
      c.moveTo(gx + k * 0.4, gy);
      c.lineTo(gx + k, gy - 9 - r() * 5);
      c.stroke();
    }
  }
  for (let i = 0; i < (w * h) / 42000; i++) {
    const gx = x + r() * w,
      gy = y + r() * h;
    c.fillStyle = r() > 0.4 ? '#fffdf0' : '#ffd84a';
    for (let k = 0; k < 5; k++) {
      c.beginPath();
      c.arc(gx + Math.cos(k * 1.257) * 6, gy + Math.sin(k * 1.257) * 6, 4.6, 0, 7);
      c.fill();
    }
    c.fillStyle = '#ffb021';
    c.beginPath();
    c.arc(gx, gy, 4, 0, 7);
    c.fill();
  }
}
function rows(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  tw: number,
  th: number,
  r: () => number,
  tones: number[],
) {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  for (let j = 0; j * th < h; j++)
    for (let i = -1; i * tw < w; i++)
      slab(c, x + i * tw + (j % 2 ? tw / 2 : 0) + 3, y + j * th + 3, tw - 6, th - 7, pick(r, tones));
  c.restore();
}
function rosette(
  c: CanvasRenderingContext2D,
  R: number[],
  cut: number[],
  r: () => number,
  tone: (ring: number, i: number) => string,
) {
  for (let k = 0; k + 1 < R.length; k++)
    for (let i = 0, n = cut[k]!; i < n; i++)
      wedge(
        c,
        1000,
        600,
        R[k]! * U,
        R[k + 1]! * U,
        ((i + (k % 2) / 2) / n) * 6.2832,
        ((i + 1 + (k % 2) / 2) / n) * 6.2832,
        tone(k, i),
      );
}
function paintFloor(a: Arena, c: CanvasRenderingContext2D, W: number, H: number) {
  const r = rng(12),
    warm = C.cream,
    seam = '#c9aa74';
  if (a.id === 'court') {
    grass(c, 0, 0, W, H, r);
    const edge = (f: () => void) => {
      c.fillStyle = 'rgba(40,96,40,.35)';
      c.save();
      c.translate(0, 7);
      f();
      c.restore();
      c.fillStyle = seam;
      f();
    };
    edge(() => {
      c.beginPath();
      c.roundRect(0, 488, W, 224, 0);
      c.roundRect(888, 0, 224, H, 0);
      c.fill();
      c.beginPath();
      c.arc(1000, 600, 330, 0, 7);
      c.fill();
    });
    rows(c, 4, 494, W - 8, 212, 118, 71, r, warm);
    c.save();
    c.translate(1000, 600);
    c.rotate(Math.PI / 2);
    rows(c, -600, -106, 1200, 212, 118, 71, r, warm);
    c.restore();
    c.fillStyle = seam;
    c.beginPath();
    c.arc(1000, 600, 326, 0, 7);
    c.fill();
    rosette(c, [0.7, 1.35, 2, 2.65, 3.24], [10, 16, 22, 28], r, k =>
      k === 2 ? hex(0x86cfc4, 0.97 + r() * 0.06) : pick(r, warm),
    );
  } else if (a.id === 'bridges') {
    c.fillStyle = seam;
    c.fillRect(0, 0, W, H);
    for (let y = 0; y < 12; y++)
      for (let x = 0; x < 20; x++)
        slab(
          c,
          x * 100 + 3,
          y * 100 + 3,
          94,
          93,
          (x + y) % 2 ? hex(0xf6e6c4, 0.97 + r() * 0.05) : hex(0xe4c591, 0.97 + r() * 0.05),
          10,
        );
    for (const y of [400, 800 - 65])
      for (let x = 0; x < 20; x++)
        slab(c, x * 100 + 3, y + 3, 94, 60, hex(x % 2 ? 0x7cc9be : 0x92d6cb, 0.97 + r() * 0.05), 8);
    for (let i = 0; i < 46; i++) {
      const x = r() * W,
        y = r() * H;
      c.fillStyle = r() > 0.5 ? 'rgba(104,178,74,.85)' : 'rgba(126,200,84,.85)';
      for (let k = 0; k < 6; k++) {
        c.beginPath();
        c.arc(
          Math.round(x / 100) * 100 + (r() - 0.5) * 36,
          Math.round(y / 100) * 100 + (r() - 0.5) * 30,
          5 + r() * 8,
          0,
          7,
        );
        c.fill();
      }
    }
  } else {
    c.fillStyle = '#c98a55';
    c.fillRect(0, 0, W, H);
    rows(c, 0, 0, W, H, 104, 60, r, [0xf2b985, 0xecae78, 0xf6c596, 0xe8a56c]);
    c.fillStyle = 'rgba(110,62,24,.3)';
    c.beginPath();
    c.arc(1000, 608, 404, 0, 7);
    c.fill();
    c.fillStyle = '#fff3d6';
    c.beginPath();
    c.arc(1000, 600, 402, 0, 7);
    c.fill();
    for (let i = 0; i < 16; i++) {
      c.fillStyle = i % 2 ? '#fbe3b4' : '#2bb1a5';
      c.beginPath();
      c.moveTo(1000, 600);
      c.arc(1000, 600, 384, (i / 16) * 6.2832, ((i + 1) / 16) * 6.2832);
      c.fill();
    }
    c.fillStyle = '#fff3d6';
    c.beginPath();
    c.arc(1000, 600, 128, 0, 7);
    c.fill();
    c.fillStyle = '#ee5a36';
    c.beginPath();
    c.arc(1000, 600, 108, 0, 7);
    c.fill();
    c.strokeStyle = 'rgba(255,250,232,.95)';
    c.lineWidth = 15;
    c.lineCap = c.lineJoin = 'round';
    for (const o of [0, 1.571, 3.1416, 4.712]) {
      c.beginPath();
      c.arc(1000, 600, 335, o + 0.1, o + 0.85);
      c.stroke();
      const e = o + 0.85,
        x = 1000 + Math.cos(e) * 335,
        y = 600 + Math.sin(e) * 335;
      c.beginPath();
      for (const [q, w] of [
        [-0.09, -26],
        [0, 0],
        [-0.09, 26],
      ] as const)
        c.lineTo(1000 + Math.cos(e + q) * (335 + w), 600 + Math.sin(e + q) * (335 + w));
      c.stroke();
      void x;
      void y;
    }
    for (const d of a.doors) mat(c, d);
  }
  const g = c.createLinearGradient(0, 0, 0, 90);
  g.addColorStop(0, 'rgba(70,40,20,.3)');
  g.addColorStop(1, 'rgba(70,40,20,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, 90); // shade under the back wall
}
/** Doormat with a sun or a moon, so pairs match by shape as well as colour. */
function mat(c: CanvasRenderingContext2D, d: Door) {
  c.save();
  c.translate((d.x + 10) * U, (d.z + 6) * U);
  c.rotate(Math.atan2(d.nz, d.nx) - Math.PI / 2);
  c.fillStyle = 'rgba(90,50,20,.3)';
  c.beginPath();
  c.roundRect(-88, 4, 176, 170, 26);
  c.fill();
  c.fillStyle = hex(DOOR_TONES[d.tone]!);
  c.beginPath();
  c.roundRect(-88, -10, 176, 174, 26);
  c.fill();
  c.strokeStyle = '#fff6df';
  c.lineWidth = 9;
  c.beginPath();
  c.roundRect(-74, -10, 148, 160, 18);
  c.stroke();
  c.translate(0, 74);
  c.rotate(-(Math.atan2(d.nz, d.nx) - Math.PI / 2));
  c.fillStyle = '#fff6df';
  c.beginPath();
  if (d.tone) {
    c.arc(0, 0, 24, 0, 7);
    c.fill();
    c.lineWidth = 9;
    for (let i = 0; i < 8; i++) {
      const q = i * 0.7854;
      c.beginPath();
      c.moveTo(Math.cos(q) * 34, Math.sin(q) * 34);
      c.lineTo(Math.cos(q) * 46, Math.sin(q) * 46);
      c.stroke();
    }
  } else {
    c.arc(0, 0, 40, 0.75, 5.53);
    c.arc(16, 0, 28, 5.1, 1.18, true);
    c.closePath();
    c.fill();
  }
  c.restore();
}

/* ---- castle ---- */
const RED = () => [C.tomato, C.teal];
function blocks(
  b: Batch,
  r: () => number,
  x0: number,
  x1: number,
  h: number,
  rowsN: number,
  at: (u: number, y: number, w: number) => [number, number, number, number, number],
) {
  for (let j = 0; j < rowsN; j++) {
    let u = x0 + (j % 2 ? -0.55 : 0);
    while (u < x1) {
      const w = 0.95 + r() * 0.35,
        s = Math.max(u, x0),
        e = Math.min(u + w, x1);
      if (e - s > 0.18) {
        const [x, z, bw, bd, ry] = at((s + e) / 2, j, e - s);
        b.add(box(bw, h - 0.025, bd, 0.07), C.cream[(r() * 5) | 0]!, x, h * (j + 0.5), z, { ry, ao: 0.22 });
      }
      u += w;
    }
  }
}
function castle(b: Batch, a: Arena) {
  const r = rng(5),
    W = a.hw,
    D = a.hd;
  blocks(b, r, -W - 0.4, W + 0.4, 0.5, 3, (u, _, w) => [u, -D - 0.5 - 0.02, w - 0.025, 1, 0]);
  for (let x = -W + 0.35; x < W; x += 1.24)
    b.add(box(0.74, 0.46, 0.46, 0.08), C.cream[(r() * 5) | 0]!, x, 1.72, -D - 0.28);
  for (const s of [-1, 1]) {
    blocks(b, r, -D, D + 0.5, 0.5, 2, (u, _, w) => [s * (W + 0.45), u, 0.9, w - 0.025, 0]);
    for (let z = -D + 0.6; z < D; z += 1.24)
      if (!a.doors.some(d => Math.abs(d.nx) > 0 && d.x * s > 0 && Math.abs(d.z - z) < 1.2))
        b.add(box(0.46, 0.42, 0.72, 0.08), C.cream[(r() * 5) | 0]!, s * (W + 0.28), 1.2, z);
  }
  blocks(b, r, -W - 0.4, W + 0.4, 0.3, 1, (u, _, w) => [u, D + 0.36, w - 0.025, 0.66, 0]);
  for (let x = -W + 0.35; x < W; x += 1.24)
    b.add(box(0.7, 0.26, 0.42, 0.07), C.cream[(r() * 5) | 0]!, x, 0.42, D + 0.34);
  const drum = (x: number, z: number, R: number, h: number) => {
    const n = Math.round(R * 7);
    for (let j = 0; j * 0.5 < h; j++)
      for (let i = 0; i < n; i++) {
        const q = ((i + (j % 2) / 2) / n) * 6.2832;
        b.add(
          box((6.2832 * R) / n - 0.03, 0.475, 0.5, 0.07),
          C.cream[(r() * 5) | 0]!,
          x + Math.cos(q) * (R - 0.2),
          0.5 * (j + 0.5),
          z + Math.sin(q) * (R - 0.2),
          { ry: Math.PI / 2 - q, ao: 0.22 },
        );
      }
    b.add(cyl(R - 0.1, R - 0.1, 0.2), C.cream[2]!, x, h - 0.12, z);
    for (let i = 0; i < 8; i++) {
      const q = (i / 8) * 6.2832;
      b.add(
        box(0.5, 0.4, 0.34, 0.07),
        C.cream[(r() * 5) | 0]!,
        x + Math.cos(q) * (R - 0.12),
        h + 0.18,
        z + Math.sin(q) * (R - 0.12),
        { ry: Math.PI / 2 - q },
      );
    }
  };
  for (const s of [-1, 1]) {
    drum(s * (W + 0.95), -D - 0.95, 1.3, 2);
    b.add(new THREE.ConeGeometry(0.92, 1.15, 24), RED()[s > 0 ? 0 : 1]!, s * (W + 0.95), 2.6, -D - 0.95).add(
      ball(0.11),
      C.gold,
      s * (W + 0.95),
      3.2,
      -D - 0.95,
    );
    drum(s * (W + 0.75), D + 0.75, 0.95, 0.5);
  }
  const cloth = flat(
      [
        [-0.42, 0.62],
        [0.42, 0.62],
        [0.42, -0.62],
        [0, -0.36],
        [-0.42, -0.62],
      ],
      0.05,
    ),
    sign = flat(EMBLEM, 0.05);
  let k = 0;
  for (const x of [-8.3, -2.7, 2.7, 8.3]) {
    b.add(cloth, RED()[k++ % 2]!, x, 0.86, -D + 0.02)
      .add(sign, C.milk, x, 0.95, -D + 0.08, { s: 1.15 })
      .add(cyl(0.045, 0.045, 1.02, 8), C.woodDark, x, 1.5, -D + 0.06, { rz: Math.PI / 2 });
  }
}
function surroundings(b: Batch, a: Arena) {
  const r = rng(a.id.length * 31);
  for (let i = 0; i < 46; i++) {
    const back = i < 24,
      x = back ? -19 + (i / 23) * 38 + r() : (i % 2 ? 1 : -1) * (12.9 + r() * 5),
      z = back ? -9.2 - r() * 4.2 : -7 + r() * 15;
    if (Math.abs(x) < 3 && back && z > -10.4) continue;
    if (r() > 0.4) tree(b, x, z, 0.85 + r() * 0.5, i + 3);
    else b.add(ball(0.55, 10), [C.leaf, C.leafLight][i % 2]!, x, 0.3, z, { s: 0.8 + r() * 0.6, sy: 0.8 });
  }
  for (const [x, z, t] of [
    [-15.6, -8.4, 0],
    [15.4, -8.7, 1],
    [-5.6, -10.8, 1],
    [6.4, -10.6, 0],
  ] as const) {
    b.add(box(1.7, 1.2, 1.4, 0.08), C.milk, x, 0.6, z, { ao: 0.2 })
      .add(
        flat(
          [
            [-1.05, 0],
            [1.05, 0],
            [0, 0.95],
          ],
          1.6,
          0.05,
        ),
        RED()[t]!,
        x,
        1.18,
        z - 0.8,
      )
      .add(box(0.42, 0.7, 0.1, 0.04), C.woodDark, x, 0.36, z + 0.71)
      .add(box(0.26, 0.6, 0.26, 0.03), C.cream[2]!, x + 0.5, 1.85, z - 0.2);
  }
}
function flags(b: Batch, spots: [number, number, number, number][]) {
  const seg = 7,
    g = new THREE.BufferGeometry(),
    n = spots.length,
    pos = new Float32Array(n * (seg + 1) * 2 * 3),
    col = new Float32Array(pos.length),
    idx: number[] = [],
    K = new THREE.Color();
  spots.forEach(([x, y, z, c], f) => {
    b.add(cyl(0.035, 0.045, 1.5, 8), C.milk, x, y + 0.75, z).add(ball(0.075, 8), C.gold, x, y + 1.52, z);
    K.set(c);
    for (let i = 0; i <= seg; i++)
      for (let s = 0; s < 2; s++) {
        const o = (f * (seg + 1) + i) * 2 + s;
        col.set([K.r, K.g, K.b], o * 3);
        if (i < seg) {
          const q = (f * (seg + 1) + i) * 2;
          if (!s) idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
        }
      }
  });
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
  );
  m.castShadow = true;
  m.frustumCulled = false;
  return {
    mesh: m,
    wave(t: number) {
      let p = 0;
      for (let f = 0; f < n; f++) {
        const [x, y, z] = spots[f]!;
        for (let i = 0; i <= seg; i++) {
          const u = i / seg,
            w = Math.sin(t * 5.2 - u * 5 + f * 1.7) * 0.13 * u,
            h = 0.27 * (1 - u) + 0.015;
          for (let s = 0; s < 2; s++) {
            pos[p++] = x + u * 0.92;
            pos[p++] = y + 1.2 + (s ? -h : h) - u * 0.06 + w * 0.35;
            pos[p++] = z + w;
          }
        }
      }
      g.attributes.position!.needsUpdate = true;
      g.computeVertexNormals();
    },
  };
}

/* ---- things standing in the arena ---- */
function furniture(b: Batch, a: Arena) {
  const r = rng(21);
  for (const c of a.circles) {
    const { x, z } = c,
      R = c.r;
    if (c.k === 'pedestal') {
      b.add(
        lathe(
          [
            [0, 0],
            [R + 0.12, 0],
            [R + 0.12, 0.13],
            [R, 0.18],
            [R, 0.3],
            [R - 0.12, 0.36],
            [R - 0.16, 0.72],
            [R - 0.06, 0.78],
            [R - 0.06, 0.9],
            [0, 0.9],
          ],
          32,
        ),
        C.cream[0]!,
        x,
        0,
        z,
        { ao: 0.25 },
      )
        .add(cyl(R - 0.12, R - 0.1, 0.14, 28), C.teal, x, 0.95, z)
        .add(new THREE.TorusGeometry(R - 0.09, 0.045, 8, 32), C.gold, x, 0.9, z, { rx: Math.PI / 2 });
    } else if (c.k === 'pillar') {
      b.add(box(R * 2.1, 0.24, R * 2.1, 0.06), C.cream[2]!, x, 0.12, z, { ao: 0.25 })
        .add(
          lathe(
            [
              [0.4, 0.2],
              [0.35, 0.32],
              [0.33, 1.02],
              [0.38, 1.12],
              [0, 1.14],
            ],
            20,
          ),
          C.cream[3]!,
          x,
          0,
          z,
          { ao: 0.2 },
        )
        .add(box(0.84, 0.18, 0.84, 0.05), C.cream[1]!, x, 1.2, z)
        .add(ball(0.29, 18), z * x > 0 ? C.tomato : C.teal, x, 1.52, z);
    } else if (c.k === 'barrel') {
      b.add(
        lathe(
          [
            [0, 0],
            [R - 0.1, 0],
            [R, 0.3],
            [R, 0.62],
            [R - 0.1, 0.94],
            [R - 0.17, 0.94],
            [R - 0.19, 0.86],
            [0, 0.86],
          ],
          18,
        ),
        C.wood,
        x,
        0,
        z,
        { ao: 0.25 },
      );
      for (const y of [0.2, 0.74])
        b.add(new THREE.TorusGeometry(R - 0.015, 0.035, 6, 24), C.tealDark, x, y, z, { rx: Math.PI / 2 });
      for (let i = 0; i < 9; i++) {
        const q = i * 2.4,
          d = 0.07 * Math.sqrt(i) * 1.6;
        b.add(ball(0.13, 10), i % 3 ? 0xee3f35 : 0x9ccf3a, x + Math.cos(q) * d, 0.93 - d * 0.1, z + Math.sin(q) * d);
      }
    } else if (c.k === 'tree') {
      b.add(
        lathe(
          [
            [R - 0.16, 0],
            [R, 0],
            [R, 0.4],
            [R - 0.04, 0.46],
            [R - 0.16, 0.46],
            [R - 0.2, 0.34],
            [0, 0.34],
          ],
          32,
        ),
        C.cream[0]!,
        x,
        0,
        z,
        { ao: 0.25 },
      )
        .add(cyl(R - 0.17, R - 0.17, 0.05), 0x8a5b36, x, 0.36, z)
        .add(cyl(0.1, 0.14, 0.9, 10), C.stem, x, 0.75, z);
      for (const [y, s, n] of [
        [1.18, 0.66, 11],
        [1.98, 0.42, 7],
      ] as const) {
        b.add(ball(s, 18), C.leaf, x, y, z);
        for (let i = 0; i < n * 2; i++) {
          const q = i * 2.4,
            v = 1 - (i / (n * 2)) * 1.5,
            h = Math.sqrt(Math.max(0, 1 - v * v));
          b.add(
            new THREE.IcosahedronGeometry(s * 0.36, 1),
            i % 3 ? C.leafLight : C.leaf,
            x + Math.cos(q) * h * s * 0.82,
            y + v * s * 0.82,
            z + Math.sin(q) * h * s * 0.82,
          );
          if (i % 3 === 0)
            b.add(
              ball(0.085, 8),
              0xff9a1f,
              x + Math.cos(q + 0.7) * h * s * 1.12,
              y + v * s * 1.05,
              z + Math.sin(q + 0.7) * h * s * 1.12,
            );
        }
      }
      for (let i = 0; i < 12; i++)
        b.add(
          ball(0.09, 8),
          [0xfff8e6, 0xee5a36, 0xffd23a][i % 3]!,
          x + Math.cos(i * 0.5236) * 0.76,
          0.46,
          z + Math.sin(i * 0.5236) * 0.76,
        );
    } else if (c.k === 'fountain') {
      b.add(
        lathe(
          [
            [R - 0.2, 0.1],
            [R - 0.2, 0.5],
            [R - 0.14, 0.56],
            [R - 0.02, 0.56],
            [R + 0.02, 0.48],
            [R - 0.04, 0.4],
            [R - 0.04, 0.12],
            [R + 0.03, 0.06],
            [R + 0.03, 0],
          ].reverse() as [number, number][],
          40,
        ),
        C.cream[0]!,
        x,
        0,
        z,
        { ao: 0.25 },
      ).add(
        lathe(
          [
            [0.3, 0.2],
            [0.2, 0.45],
            [0.15, 0.9],
            [0.22, 1.02],
            [0.58, 1.16],
            [0.6, 1.24],
            [0.52, 1.25],
            [0.2, 1.12],
            [0.1, 1.12],
            [0.09, 1.45],
            [0, 1.5],
          ],
          24,
        ),
        C.cream[3]!,
        x,
        0,
        z,
      );
    } else if (c.k === 'hub') {
      b.add(
        lathe(
          [
            [0, 0],
            [R + 0.08, 0],
            [R + 0.08, 0.16],
            [R - 0.05, 0.24],
            [0.42, 0.34],
            [0.34, 0.42],
          ],
          32,
        ),
        C.cream[0]!,
        x,
        0,
        z,
        { ao: 0.2 },
      );
    }
  }
  for (const c of a.boxes) {
    const { x, z, hw, hd } = c;
    if (c.k === 'hedge') {
      b.add(box(hw * 2, 0.74, hd * 2, 0.16, 2), C.leaf, x, 0.39, z, { ao: 0.4 });
      const L = Math.max(hw, hd),
        along = hw > hd,
        n = Math.round(L * 13);
      const leaf = new THREE.IcosahedronGeometry(0.2, 1);
      for (let i = 0; i < n * 2; i++) {
        const u = (r() * 2 - 1) * (L - 0.16),
          v = (r() * 2 - 1) * (Math.min(hw, hd) - 0.12),
          y = 0.68 + r() * 0.07,
          px = x + (along ? u : v),
          pz = z + (along ? v : u);
        b.add(leaf, [C.leafLight, C.leaf, C.leaf][i % 3]!, px, y, pz, { s: 0.75 + r() * 0.5, ry: r() * 6 });
        if (i % 5 === 0) b.add(ball(0.075, 8), [0xfff8e6, 0xff7a5c, 0xffd23a][i % 3]!, px, y + 0.18, pz);
      }
    } else if (c.k === 'block') {
      b.add(box(hw * 2, 0.42, hd * 2, 0.07), C.cream[2]!, x, 0.21, z, { ao: 0.25 })
        .add(box(hw * 2 - 0.12, 0.2, hd * 2 - 0.12, 0.05), C.cream[3]!, x, 0.5, z)
        .add(box(hw * 2 - 0.4, 0.1, hd * 2 - 0.36, 0.03), 0x8a5b36, x, 0.58, z);
      for (let i = 0; i < 13; i++) {
        const px = x - hw + 0.3 + (i / 12) * (hw * 2 - 0.6),
          pz = z + ((i % 2) - 0.5) * 0.2;
        b.add(new THREE.IcosahedronGeometry(0.15, 1), i % 2 ? C.leaf : C.leafLight, px, 0.66, pz).add(
          ball(0.085, 8),
          [0xee5a36, 0xffd23a, 0xfff8e6][i % 3]!,
          px,
          0.82,
          pz,
        );
      }
    } else if (c.k === 'cart') {
      b.add(box(hw * 2 - 0.1, 0.34, hd * 2 - 0.16, 0.05), C.wood, x, 0.46, z, { ao: 0.2 }).add(
        box(hw * 2, 0.14, hd * 2, 0.05),
        x < 0 ? C.teal : C.tomato,
        x,
        0.66,
        z,
      );
      for (const s of [-1, 1])
        for (const t of [-1, 1])
          b.add(cyl(0.3, 0.3, 0.1, 18), C.woodDark, x + s * (hw - 0.4), 0.3, z + t * (hd - 0.05), {
            rx: Math.PI / 2,
          }).add(cyl(0.1, 0.1, 0.14, 10), C.gold, x + s * (hw - 0.4), 0.3, z + t * (hd - 0.05), { rx: Math.PI / 2 });
      const tones = [0xf2413a, 0xff9a1f, 0x9ccf3a];
      for (let q = 0; q < 3; q++) {
        const cx = x + (q - 1) * (hw * 0.62);
        b.add(box(hw * 0.58, 0.12, hd * 1.6, 0.03), C.woodDark, cx, 0.76, z);
        for (let i = 0; i < 12; i++)
          b.add(
            ball(0.135, 10),
            tones[(q + (x < 0 ? 0 : 1)) % 3]!,
            cx + ((i % 3) - 1) * 0.17,
            0.87 + (i % 3 === 1 ? 0.07 : 0),
            z + (((i / 3) | 0) - 1.5) * 0.24,
          );
      }
    }
  }
}
function doorway(b: Batch, d: Door, scene: THREE.Scene, mat: THREE.Material[], list: THREE.Mesh[]) {
  const ry = Math.atan2(d.nx, d.nz),
    tone = DOOR_TONES[d.tone]!,
    put = (g: THREE.BufferGeometry, c: number, u: number, y: number, o = 0.04, e: { rz?: number; s?: number } = {}) =>
      b.add(g, c, d.x + Math.cos(ry) * u + d.nx * o, y, d.z - Math.sin(ry) * u + d.nz * o, { ry, ...e });
  for (const s of [-1, 1]) {
    put(box(0.36, 1.05, 0.5, 0.07), C.cream[3]!, s * 0.92, 0.52);
    put(box(0.46, 0.2, 0.58, 0.05), C.cream[2]!, s * 0.92, 0.1);
  }
  for (let i = 0; i < 7; i++) {
    const q = (i / 6) * Math.PI;
    put(box(0.44, 0.36, 0.5, 0.07), i % 2 ? tone : C.cream[3]!, Math.cos(q) * 0.92, 1.06 + Math.sin(q) * 0.8, 0.04, {
      rz: q - Math.PI / 2,
    });
  }
  put(ball(0.17, 12), C.gold, 0, 2.1);
  const back = new THREE.Shape();
  back.moveTo(-0.76, 0);
  back.lineTo(-0.76, 1);
  back.absarc(0, 1, 0.76, Math.PI, 0, true);
  back.lineTo(0.76, 0);
  const p = new THREE.Mesh(new THREE.ShapeGeometry(back, 20), mat[d.tone]!);
  p.position.set(d.x + d.nx * 0.06, 0.02, d.z + d.nz * 0.06);
  p.rotation.y = ry;
  scene.add(p);
  list.push(p);
}

export function buildSet(scene: THREE.Scene, a: Arena): SetPieces {
  const solid = new Batch(),
    mat = toy(),
    moves: ((t: number, dt: number) => void)[] = [];
  let armPivot: THREE.Object3D | null = null,
    crates: THREE.InstancedMesh | null = null,
    crownY = 1.02;
  castle(solid, a);
  surroundings(solid, a);
  furniture(solid, a);
  const floorTex = canvas(2000, 1200, (c, w, h) => paintFloor(a, c, w, h)),
    floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 });
  const field = canvas(1024, 768, (c, w, h) => {
    const r = rng(3);
    c.fillStyle = '#6dbd49';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      c.fillStyle = r() > 0.5 ? 'rgba(134,208,92,.35)' : 'rgba(76,160,62,.28)';
      c.beginPath();
      c.ellipse(r() * w, r() * h, 20 + r() * 60, 12 + r() * 28, r() * 3, 0, 7);
      c.fill();
    }
    c.strokeStyle = '#e8cf95';
    c.lineWidth = 34;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(w / 2, h * 0.3);
    c.bezierCurveTo(w * 0.47, h * 0.2, w * 0.56, h * 0.14, w * 0.5, -20);
    c.stroke();
  });
  const outside = new THREE.Mesh(
    new THREE.PlaneGeometry(64, 48),
    new THREE.MeshStandardMaterial({ map: field, roughness: 0.95 }),
  );
  outside.rotation.x = -Math.PI / 2;
  outside.position.y = -0.06;
  outside.receiveShadow = true;
  if (!a.land) {
    scene.add(outside);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(a.hw * 2, a.hd * 2), floorMat);
    f.rotation.x = -Math.PI / 2;
    f.receiveShadow = true;
    scene.add(f);
  } else {
    outside.geometry.dispose(); // the field needs a gap where the moat runs
    for (const s of [-1, 1]) {
      const g = new THREE.PlaneGeometry(64, 22.4),
        uv = g.attributes.uv!;
      for (let i = 0; i < uv.count; i++) uv.setY(i, s < 0 ? 0.53 + uv.getY(i) * 0.47 : uv.getY(i) * 0.47);
      const m = new THREE.Mesh(g, outside.material);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, -0.06, s * (1.35 + 11.2));
      m.receiveShadow = true;
      scene.add(m);
    }
    const r = rng(8),
      [L0, L1] = a.land.rects;
    for (const q of [L0!, L1!]) {
      const g = new THREE.PlaneGeometry(q[2] - q[0], q[3] - q[1]),
        uv = g.attributes.uv!,
        v0 = 1 - (q[3] + a.hd) / (a.hd * 2),
        v1 = 1 - (q[1] + a.hd) / (a.hd * 2);
      for (let i = 0; i < uv.count; i++) uv.setY(i, v0 + uv.getY(i) * (v1 - v0));
      const m = new THREE.Mesh(g, floorMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(0, 0, (q[1] + q[3]) / 2);
      m.receiveShadow = true;
      scene.add(m);
    }
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) {
        let x = -21 + (j % 2) * 0.5;
        while (x < 21) {
          const w = 0.9 + r() * 0.4;
          if (j || Math.abs(x + w / 2) > 2.1)
            solid.add(
              box(w - 0.03, 0.46, 0.5, 0.07),
              [0xe9d3a8, 0xdcc294, 0xd2b684, 0xe2caa0][(r() * 4) | 0]!,
              x + w / 2,
              -0.21 - j * 0.48,
              s * (1.35 + 0.22),
            );
          x += w;
        }
      }
    }
    const wood = [0xd39250, 0xc98745, 0xdd9f5e, 0xbf7c3b];
    for (const q of a.land.rects.slice(2)) {
      const cx = (q[0] + q[2]) / 2,
        w = q[2] - q[0];
      for (let i = 0; i < 9; i++)
        solid.add(box(w, 0.14, 0.34, 0.04), wood[(r() * 4) | 0]!, cx, 0.0, -1.44 + i * 0.36, {
          ry: (r() - 0.5) * 0.02,
        });
      for (const s of [-1, 1]) {
        solid.add(box(0.16, 0.26, 3.1, 0.05), C.woodDark, cx + s * (w / 2 - 0.02), -0.12, 0);
        for (const z of [-1.5, 1.5])
          solid
            .add(cyl(0.12, 0.14, 0.62, 10), C.woodDark, cx + s * (w / 2 + 0.06), 0.25, z)
            .add(ball(0.15, 10), s * z > 0 ? C.tomato : C.teal, cx + s * (w / 2 + 0.06), 0.6, z);
      }
    }
    const [dx, dz, dr] = a.land.discs[0]!;
    solid.add(cyl(dr, dr - 0.12, 1.5, 48), 0xe2caa0, dx, -0.755, dz);
    const top = new THREE.Mesh(
      new THREE.CircleGeometry(dr, 48),
      new THREE.MeshStandardMaterial({
        roughness: 0.8,
        map: canvas(512, 512, (c, w) => {
          c.fillStyle = '#c9aa74';
          c.fillRect(0, 0, w, w);
          const k = rng(4);
          for (const [r0, r1, n] of [
            [52, 118, 9],
            [118, 186, 15],
            [186, 255, 20],
          ] as const)
            for (let i = 0; i < n; i++)
              wedge(
                c,
                256,
                256,
                r0,
                r1,
                (i / n) * 6.2832,
                ((i + 1) / n) * 6.2832,
                n === 15 ? hex(i % 2 ? 0x7cc9be : 0x92d6cb) : hex(C.cream[(k() * 5) | 0]!),
                2.5,
              );
        }),
      }),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.set(dx, 0.012, dz);
    top.receiveShadow = true;
    scene.add(top);
    const ripple = (s: number, bg: string | null) => {
      const t = canvas(512, 256, (c, w, h) => {
        if (bg) {
          c.fillStyle = bg;
          c.fillRect(0, 0, w, h);
        }
        const k = rng(s);
        c.lineCap = 'round';
        for (let i = 0; i < 34; i++) {
          const x = k() * w,
            y = k() * h,
            l = 18 + k() * 40;
          c.strokeStyle = bg ? `rgba(140,232,240,${0.35 + k() * 0.4})` : `rgba(255,255,255,${0.35 + k() * 0.45})`;
          c.lineWidth = bg ? 9 : 5;
          for (const ox of [-w, 0, w]) {
            c.beginPath();
            c.moveTo(x + ox - l, y);
            c.quadraticCurveTo(x + ox, y - 9, x + ox + l, y);
            c.stroke();
          }
        }
      });
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(7, 1);
      return t;
    };
    const t1 = ripple(2, '#2aa7cf'),
      t2 = ripple(9, null);
    const w1 = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 3.2),
        new THREE.MeshStandardMaterial({ map: t1, roughness: 0.25 }),
      ),
      w2 = new THREE.Mesh(
        w1.geometry,
        new THREE.MeshBasicMaterial({ map: t2, transparent: true, opacity: 0.75, depthWrite: false }),
      );
    w1.rotation.x = w2.rotation.x = -Math.PI / 2;
    w1.position.y = -0.8;
    w2.position.y = -0.76;
    w1.receiveShadow = true;
    scene.add(w1, w2);
    const foam = new THREE.Mesh(new THREE.PlaneGeometry(46, 0.09), new THREE.MeshBasicMaterial({ color: 0xeafcff })),
      foam2 = foam.clone();
    foam.rotation.x = foam2.rotation.x = -Math.PI / 2;
    foam.position.set(0, -0.74, -1.33);
    foam2.position.set(0, -0.74, 1.33);
    scene.add(foam, foam2);
    moves.push(t => {
      t1.offset.x = t * 0.035;
      t2.offset.x = t * 0.075;
      t2.offset.y = Math.sin(t * 0.8) * 0.02;
    });
  }
  if (a.id === 'court') {
    const f = a.circles.find(c => c.k === 'fountain')!,
      water = new THREE.MeshStandardMaterial({ color: 0x4cc7e6, roughness: 0.15 }),
      s1 = new THREE.Mesh(new THREE.CircleGeometry(f.r - 0.18, 32), water),
      s2 = new THREE.Mesh(new THREE.CircleGeometry(0.53, 24), water);
    s1.rotation.x = s2.rotation.x = -Math.PI / 2;
    s1.position.set(f.x, 0.4, f.z);
    s2.position.set(f.x, 1.2, f.z);
    s1.receiveShadow = true;
    scene.add(s1, s2);
    const N = 90,
      drops = new THREE.InstancedMesh(
        new THREE.IcosahedronGeometry(0.045, 1),
        new THREE.MeshStandardMaterial({ color: 0xd8f7ff, roughness: 0.2 }),
        N,
      ),
      o = new THREE.Object3D(),
      k0 = rng(77),
      seed = Array.from({ length: N }, () => [k0(), k0() * 6.283, 0.85 + k0() * 0.3] as const);
    drops.frustumCulled = false;
    scene.add(drops);
    moves.push(t => {
      for (let i = 0; i < N; i++) {
        const up = i < 26,
          [p, q, v] = seed[i]!,
          k = (t * (up ? 1.5 : 1.25) * v + p) % 1,
          R = up ? 0.42 * k * v : 0.55 + 0.4 * k * v;
        o.position.set(
          f.x + Math.cos(q) * R,
          up ? 1.45 + (1.5 * k - 1.75 * k * k) * v : 1.2 + 0.3 * k - 1.1 * k * k,
          f.z + Math.sin(q) * R,
        );
        o.scale.setScalar(up ? 1.3 - k * 0.4 : 1.15 - k * 0.3);
        o.updateMatrix();
        drops.setMatrixAt(i, o.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    });
  }
  if (a.arm) {
    const b = new Batch(),
      n = 6,
      step = (a.arm.len - a.arm.from) / n;
    b.add(
      lathe(
        [
          [0.3, 0.3],
          [0.3, 1.3],
          [0.5, 1.4],
          [0.5, 1.54],
          [0, 1.54],
        ],
        24,
      ),
      C.milk,
    )
      .add(cyl(0.42, 0.44, 0.14, 24), C.tomato, 0, 1.6, 0)
      .add(new THREE.TorusGeometry(0.46, 0.05, 8, 28), C.gold, 0, 1.54, 0, { rx: Math.PI / 2 });
    for (let i = 0; i < 3; i++) b.add(cyl(0.315, 0.315, 0.14, 24), i % 2 ? C.teal : C.tomato, 0, 0.88 + i * 0.17, 0);
    for (const s of [-1, 1]) {
      for (let i = 0; i < n; i++)
        b.add(
          cyl(0.2, 0.2, step, 16),
          i % 2 ? C.milk : C.tomato,
          s * (a.arm.from - 0.35 + (i + 0.5) * (step + 0.05)),
          0.56,
          0,
          { rz: Math.PI / 2 },
        );
      b.add(ball(0.34, 18), C.tomato, s * (a.arm.len - 0.05), 0.56, 0).add(
        new THREE.TorusGeometry(0.33, 0.05, 8, 24),
        C.gold,
        s * (a.arm.len - 0.05),
        0.56,
        0,
        { ry: Math.PI / 2 },
      );
    }
    armPivot = b.mesh(mat);
    scene.add(armPivot);
    crownY = 1.7;
  }
  if (a.crates.length) {
    const b = new Batch(),
      s = 0.92;
    b.add(box(s - 0.08, s - 0.08, s - 0.08, 0.03), 0xd9a05c, 0, s / 2, 0);
    const e = 0.13;
    for (const y of [e / 2, s - e / 2])
      for (const q of [-1, 1])
        b.add(box(s, e, e, 0.03), 0xb97836, 0, y, (q * (s - e)) / 2).add(
          box(e, e, s, 0.03),
          0xb97836,
          (q * (s - e)) / 2,
          y,
          0,
        );
    for (const x of [-1, 1])
      for (const z of [-1, 1]) b.add(box(e, s, e, 0.03), 0xb97836, (x * (s - e)) / 2, s / 2, (z * (s - e)) / 2);
    b.add(box(s * 1.12, e * 0.8, e * 0.7, 0.02), 0xc98745, 0, s - 0.045, 0, { ry: Math.PI / 4 }).add(
      box(s * 1.05, e * 0.8, e * 0.7, 0.02),
      0xc98745,
      0,
      s / 2,
      s / 2 - 0.05,
      { rz: 0.74 },
    );
    crates = new THREE.InstancedMesh(b.geometry(), mat, a.crates.length);
    crates.castShadow = crates.receiveShadow = true;
    crates.frustumCulled = false;
    scene.add(crates);
    const spots: [number, number, number, number][] = [];
    for (let i = 0; i < 26; i++) {
      const u = i / 25,
        sag = Math.sin(((u * 3) % 1) * Math.PI) * 0.22;
      spots.push([-9.6 + u * 19.2, 1.62 - sag, -5.86, i % 2 ? (i % 4 === 1 ? C.tomato : C.gold) : C.milk]);
    }
    const tri = flat(
      [
        [-0.17, 0],
        [0.17, 0],
        [0, -0.34],
      ],
      0.03,
      0.01,
    );
    for (const [x, y, z, c] of spots)
      if (!a.doors.some(d => d.nz > 0 && Math.abs(d.x - x) < 1.25)) solid.add(tri, c, x, y, z);
  }
  if (a.doors.length) {
    const mats = DOOR_TONES.map(
        c =>
          new THREE.MeshBasicMaterial({
            map: canvas(256, 256, (x, w) => {
              x.fillStyle = hex(c, 0.72);
              x.fillRect(0, 0, w, w);
              x.translate(128, 128);
              x.lineCap = 'round';
              for (let k = 0; k < 4; k++) {
                x.rotate(Math.PI / 2);
                x.strokeStyle = k % 2 ? hex(c, 1.35) : '#fff3d6';
                x.lineWidth = k % 2 ? 22 : 12;
                x.beginPath();
                for (let q = 0; q < 4.4; q += 0.15) {
                  const R = 8 + q * 34;
                  x.lineTo(Math.cos(q) * R, Math.sin(q) * R);
                }
                x.stroke();
              }
            }),
          }),
      ),
      doors: THREE.Mesh[] = [];
    for (const m of mats) {
      m.map!.center.set(0.5, 0.5);
      m.map!.wrapS = m.map!.wrapT = THREE.RepeatWrapping;
      m.map!.repeat.set(0.52, 0.52);
      m.map!.offset.set(0.5, 0.0);
    }
    for (const d of a.doors) doorway(solid, d, scene, mats, doors);
    for (const p of doors) {
      const uv = p.geometry.attributes.uv!,
        q = p.geometry.attributes.position!;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, q.getX(i) / 2 + 0.5, (q.getY(i) - 0.9) / 2 + 0.5);
    }
    for (const m of mats) {
      m.map!.repeat.set(1, 1);
      m.map!.offset.set(0, 0);
    }
    moves.push(t => {
      for (const m of mats) m.map!.rotation = t * 1.6;
    });
  }
  const poles: [number, number, number, number][] = [
      [-10.95, 3.1, -6.95, C.tomato],
      [10.95, 3.1, -6.95, C.teal],
      [-5.6, 1.5, -6.75, C.teal],
      [5.6, 1.5, -6.75, C.tomato],
      [-10.75, 0.5, 6.75, C.teal],
      [10.75, 0.5, 6.75, C.tomato],
      [-10.5, 1, -1.6, C.gold],
      [10.5, 1, -1.6, C.gold],
    ],
    fl = flags(solid, poles);
  scene.add(fl.mesh);
  moves.push(t => fl.wave(t));
  scene.add(solid.mesh(mat));
  return {
    armPivot,
    crates,
    crownY,
    move(t, dt) {
      for (const m of moves) m(t, dt);
    },
  };
}
