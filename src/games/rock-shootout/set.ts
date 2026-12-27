import * as THREE from 'three';
import { rng } from '../../tv/kit/math';
import { blob, Builder, canvasTex, shape } from './build';
import { T, type Arena, type Gun } from './tune';

export const C = {
  moon: 0xf1ecfa,
  moonDark: 0xddd2ef,
  moonEdge: 0xc4b4e2,
  under: 0x9a86cc,
  sky: 0x6a57c8,
  coral: 0xee7a50,
  coralDark: 0xd2603c,
  plum: 0x8069c4,
  cream: 0xfff6e0,
  butter: 0xffc83d,
  tomato: 0xee4b3a,
  teal: 0x17a398,
  ink: 0x2b1740,
};
const star = (r: number) =>
  shape(
    Array.from({ length: 10 }, (_, i) => {
      const q = i % 2 ? r * 0.48 : r,
        a = (i / 10) * 6.2832;
      return [Math.sin(a) * q, Math.cos(a) * q] as [number, number];
    }),
  );

/** Lumpy stone around the origin, radius about 1. */
export function stone(seed: number, color: number, light: number) {
  const g = new THREE.IcosahedronGeometry(1, 3),
    p = g.attributes.position!,
    r = rng(seed),
    cuts = Array.from({ length: 15 }, () => ({
      v: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(),
      k: 0.74 + r() * 0.17,
    })),
    v = new THREE.Vector3(),
    col = new Float32Array(p.count * 3),
    a = new THREE.Color(color),
    b = new THREE.Color(light),
    c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let q = 1.08;
    for (const o of cuts) {
      const d = v.dot(o.v);
      if (d > 0.2) q = Math.min(q, o.k / d);
    }
    v.multiplyScalar(q);
    p.setXYZ(i, v.x, v.y * 0.86, v.z);
  }
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3;
    c.copy(a).lerp(b, Math.max(0, Math.min(1, y * 0.7 + 0.25 + r() * 0.18)));
    for (let k = 0; k < 3; k++) {
      col[(i + k) * 3] = c.r;
      col[(i + k) * 3 + 1] = c.g;
      col[(i + k) * 3 + 2] = c.b;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export interface SetPieces {
  rocks: THREE.Mesh[];
  rocket: THREE.Group;
  planets: THREE.Group;
  move(t: number): void;
}
/** A little moon in a violet sky. Coral rocks fly about and break; the plum ones stay put. */
export function buildSet(
  scene: THREE.Scene,
  a: Arena,
  sim: { r: number; fixed: boolean; x: number; z: number }[],
): SetPieces {
  const r = rng(11),
    b = new Builder(),
    edge = (n: number, v: number) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * 6.2832;
        return (Math.abs(Math.cos(a)) ** 5 + Math.abs(Math.sin(a)) ** 5) ** -0.2 * (1 + (r() - 0.5) * v);
      });
  b.slab(blob(11.6, 7.45, edge(44, 0.025)), 0.7, C.moon, { p: [0, -0.7, 0] }, 0.18)
    .slab(blob(11.3, 7.2, edge(40, 0.035)), 1, C.moonEdge, { p: [0, -1.5, 0] }, 0.25)
    .slab(blob(10, 6.1, edge(30, 0.09)), 1.4, C.under, { p: [0, -2.7, 0] }, 0.4);
  // Craters are only drawn on, so nobody trips over them.
  for (const [x, z, q] of [
    [-7.4, -3.7, 1.05],
    [-1.9, 3.7, 1.3],
    [7.2, 3.9, 0.85],
    [2.6, -3.9, 1],
    [-8.3, 2.2, 0.7],
    [6.6, -0.6, 1.2],
    [-3.2, -0.9, 0.8],
    [9.2, -3.9, 0.6],
    [1.6, 1.4, 0.55],
  ] as const)
    b.cyl(q, q, 0.012, C.moonDark, { p: [x, 0.006, z] }, 30)
      .ring(q, 0.07, 0xfbf8ff, { p: [x, 0.005, z], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.55] })
      .cyl(q * 0.5, q * 0.5, 0.012, C.moonEdge, { p: [x - q * 0.12, 0.013, z - q * 0.1], s: [1, 1, 0.8] }, 24);
  // Knee-high pebbles show where the ground ends.
  const rim = (x: number, z: number) => {
    const s = 0.26 + r() * 0.16;
    b.ball(s, [C.moonEdge, 0xb7a4dc, 0xd3c6ec][(r() * 3) | 0]!, {
      p: [x, s * 0.45, z],
      r: [0, r() * 6, 0],
      s: [1.15, 0.85, 1],
    });
  };
  for (let x = -T.hw - 0.3; x <= T.hw + 0.31; x += 0.687) {
    rim(x + r() * 0.12, -T.hd - 0.42);
    rim(x + r() * 0.12, T.hd + 0.42);
  }
  for (let z = -T.hd + 0.3; z <= T.hd - 0.2; z += 0.68) {
    rim(-T.hw - 0.42, z + r() * 0.1);
    rim(T.hw + 0.42, z + r() * 0.1);
  }
  b.at({ p: [-10.9, 0, -6.3] }, () => {
    b.cyl(0.05, 0.05, 2.1, C.cream, { p: [0, 1.05, 0] }, 10)
      .ball(0.1, C.butter, { p: [0, 2.15, 0] })
      .box(1.05, 0.62, 0.06, C.butter, { p: [0.55, 1.72, 0] }, 0.03)
      .slab(star(0.21), 0.05, C.cream, { p: [0.55, 1.72, 0.02], r: [Math.PI / 2, 0, 0] }, 0.01);
  });
  scene.add(b.mesh(0.75));
  const far = new Builder();
  for (let i = 0; i < 34; i++) {
    const s = 0.16 + r() * 0.22,
      x = (r() * 2 - 1) * 24,
      z = (r() * 2 - 1) * 17;
    far.slab(star(s), 0.08, i % 4 ? C.cream : C.butter, { p: [x, -9 - r() * 3, z], r: [0, r() * 6, 0] }, 0.02);
  }
  scene.add(far.mesh(0.6, {}, false));
  const planets = new THREE.Group(),
    pl = new Builder();
  pl.at({ p: [-15.5, -6.5, -9.5] }, () => {
    pl.ball(2.5, C.butter).ring(3.7, 0.3, C.cream, { r: [1.15, 0.35, 0], s: [1, 1, 0.3] });
  })
    .at({ p: [16.5, -7, -8] }, () => {
      pl.ball(1.9, C.teal);
      for (const q of [0.5, 2.1, 4])
        pl.ball(0.5, 0x3fc4b8, { p: [Math.cos(q) * 1.2, 1.35, Math.sin(q) * 1], s: [1, 0.4, 1] });
    })
    .at({ p: [15, -7.5, 9.5] }, () =>
      pl.ball(1.5, 0xf58fb8).ball(0.45, 0xfbb4d0, { p: [-0.4, 1.3, 0.2], s: [1, 0.4, 1] }),
    );
  planets.add(pl.mesh(0.6, {}, false));
  scene.add(planets);
  const rk = new Builder();
  rk.lathe(
    [
      [0, 1.25],
      [0.2, 1],
      [0.36, 0.5],
      [0.4, 0],
      [0.32, -0.55],
      [0, -0.55],
    ],
    C.cream,
  )
    .lathe(
      [
        [0, 1.3],
        [0.22, 1.02],
        [0.31, 0.72],
        [0, 0.72],
      ],
      C.tomato,
    )
    .ball(0.19, 0x5cc9e8, { p: [0, 0.32, 0.29] })
    .ring(0.2, 0.05, C.butter, { p: [0, 0.32, 0.36] });
  for (let i = 0; i < 3; i++)
    rk.box(
      0.09,
      0.62,
      0.5,
      C.tomato,
      { p: [Math.sin(i * 2.094) * 0.42, -0.5, Math.cos(i * 2.094) * 0.42], r: [0, i * 2.094, 0] },
      0.04,
    );
  rk.lathe(
    [
      [0, -1.25],
      [0.16, -0.85],
      [0.2, -0.55],
      [0, -0.55],
    ],
    C.butter,
  );
  const rocket = new THREE.Group(),
    body = rk.mesh(0.4, {}, false);
  body.rotation.x = Math.PI / 2;
  rocket.add(body);
  rocket.scale.setScalar(1.3);
  scene.add(rocket);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, flatShading: true }),
    coral = [1, 2, 3].map(s => stone(s * 17, C.coralDark, 0xffa06a)),
    plum = [4, 5].map(s => stone(s * 13, 0x5f4aa6, 0x9d87dc));
  const rocks = sim.map((k, i) => {
    const m = new THREE.Mesh(k.fixed ? plum[i % 2]! : coral[i % 3]!, mat);
    m.castShadow = m.receiveShadow = true;
    m.scale.setScalar(k.r);
    m.position.set(k.x, 0.7, k.z);
    scene.add(m);
    return m;
  });
  return {
    rocks,
    rocket,
    planets,
    move(t) {
      planets.position.y = Math.sin(t * 0.4) * 0.3;
      const q = t * 0.22;
      rocket.position.set(Math.cos(q) * 15.5, -3.2, Math.sin(q) * 11 - 1);
      rocket.rotation.y = Math.atan2(-Math.sin(q) * 15.5, Math.cos(q) * 11);
      rocket.rotation.z = Math.sin(t * 2) * 0.12;
      void a;
    },
  };
}

/** Toy blasters. They point along +Z and the grip sits at the origin. */
export function blaster(gun: Gun) {
  const b = new Builder(),
    Z = Math.PI / 2,
    tube = (r: number, l: number, c: number, x: number, y: number, z: number) =>
      b.cyl(r, r, l, c, { p: [x, y, z + l / 2], r: [Z, 0, 0] }, 16);
  b.box(0.12, 0.26, 0.14, C.ink, { p: [0, -0.1, 0], r: [0.25, 0, 0] }, 0.04);
  if (gun === 'pistol') {
    b.box(0.2, 0.2, 0.42, C.cream, { p: [0, 0.08, 0.1] }, 0.06);
    tube(0.075, 0.2, C.butter, 0, 0.09, 0.28);
  } else if (gun === 'rapid') {
    b.box(0.2, 0.2, 0.4, C.cream, { p: [0, 0.08, 0.08] }, 0.06).cyl(
      0.17,
      0.17,
      0.14,
      0xff8a1f,
      { p: [0, -0.02, 0.22] },
      18,
    );
    tube(0.055, 0.5, C.ink, 0, 0.1, 0.26);
    tube(0.085, 0.1, 0xff8a1f, 0, 0.1, 0.68);
  } else if (gun === 'triple') {
    b.box(0.36, 0.2, 0.36, C.cream, { p: [0, 0.08, 0.08] }, 0.06);
    for (const x of [-0.13, 0, 0.13]) tube(0.065, 0.3, C.teal, x, 0.1, 0.24);
  } else if (gun === 'big') {
    tube(0.2, 0.5, C.cream, 0, 0.12, -0.12);
    tube(0.25, 0.22, C.tomato, 0, 0.12, 0.34);
    b.ball(0.2, C.tomato, { p: [0, 0.12, -0.12] });
  } else {
    b.box(0.2, 0.2, 0.34, C.cream, { p: [0, 0.08, 0.06] }, 0.06);
    for (let i = 0; i < 4; i++) b.ring(0.11, 0.035, 0xff7ac6, { p: [0, 0.1, 0.28 + i * 0.085] });
    b.ball(0.11, C.butter, { p: [0, 0.1, 0.64] });
  }
  return b.geometry();
}

export const TONES: Record<string, number> = {
  rapid: 0xff8a1f,
  triple: 0x17a398,
  big: 0xee4b3a,
  bounce: 0xf065b4,
  heart: 0xffffff,
};
/** Big picture for each bonus, readable from the sofa. */
export function icon(kind: string) {
  return canvasTex(160, 160, c => {
    c.translate(80, 80);
    c.lineCap = c.lineJoin = 'round';
    const paint = (f: () => void) => {
      c.strokeStyle = c.fillStyle = '#2B1740';
      c.lineWidth = 34;
      f();
      c.strokeStyle = c.fillStyle = kind === 'heart' ? '#ff4766' : '#FFF6E0';
      c.lineWidth = 17;
      f();
    };
    if (kind === 'heart')
      paint(() => {
        heart(c, 0, 0, 44);
        c.stroke();
        c.fill();
      });
    else if (kind === 'rapid')
      paint(() => {
        for (const x of [-38, 0, 38]) {
          c.beginPath();
          c.moveTo(x - 14, -28);
          c.lineTo(x + 14, 0);
          c.lineTo(x - 14, 28);
          c.stroke();
        }
      });
    else if (kind === 'triple')
      paint(() => {
        for (const a of [-0.6, 0, 0.6]) {
          c.beginPath();
          c.moveTo(Math.sin(a) * 14, 40 - Math.cos(a) * 14);
          c.lineTo(Math.sin(a) * 74, 40 - Math.cos(a) * 80);
          c.stroke();
        }
      });
    else if (kind === 'big')
      paint(() => {
        c.beginPath();
        c.arc(0, 0, 32, 0, 7);
        c.stroke();
        c.fill();
      });
    else
      paint(() => {
        c.beginPath();
        c.moveTo(-50, -30);
        c.lineTo(-18, 32);
        c.lineTo(14, -30);
        c.lineTo(42, 24);
        c.moveTo(48, -6);
        c.lineTo(44, 28);
        c.lineTo(14, 18);
        c.stroke();
      });
  });
}
function heart(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const t = (i / 40) * Math.PI * 2;
    c.lineTo(
      x + (16 * Math.sin(t) ** 3 * r) / 17,
      y - ((13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * r) / 17,
    );
  }
  c.closePath();
}
/** Three hearts, drawn once for every amount of life. */
export const hearts = () =>
  Array.from({ length: T.life + 1 }, (_, life) =>
    canvasTex(264, 96, c => {
      for (let i = 0; i < 3; i++) {
        const x = 48 + i * 84,
          fill = Math.max(0, Math.min(2, life - i * 2)) / 2;
        c.lineJoin = 'round';
        heart(c, x, 46, 34);
        c.strokeStyle = '#2B1740';
        c.lineWidth = 16;
        c.stroke();
        c.fillStyle = '#5b4a78';
        c.fill();
        if (fill) {
          c.save();
          c.beginPath();
          c.rect(x - 44, 0, 88 * fill, 96);
          c.clip();
          heart(c, x, 46, 34);
          c.fillStyle = '#ff4766';
          c.fill();
          c.restore();
        }
      }
    }),
  );
