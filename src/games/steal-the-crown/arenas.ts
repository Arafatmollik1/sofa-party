/** Layouts only, no graphics, so the rules can run without a browser. x is right, z is towards the viewer. */
export type Kind = 'pedestal' | 'fountain' | 'tree' | 'pillar' | 'hedge' | 'cart' | 'barrel' | 'hub' | 'block';
export interface Circle {
  k: Kind;
  x: number;
  z: number;
  r: number;
}
export interface Box {
  k: Kind;
  x: number;
  z: number;
  hw: number;
  hd: number;
}
/** `nx, nz` points out of the door into the arena. `to` is the partner's index. */
export interface Door {
  x: number;
  z: number;
  nx: number;
  nz: number;
  to: number;
  tone: number;
}
export interface Arena {
  id: 'court' | 'bridges' | 'market';
  hw: number;
  hd: number;
  circles: Circle[];
  boxes: Box[];
  doors: Door[];
  crates: [number, number][];
  spawns: [number, number][];
  land: { rects: [number, number, number, number][]; discs: [number, number, number][] } | null; // null: solid ground everywhere
  arm: { from: number; len: number; thick: number; speed: number } | null;
}
const ring = (r: number): [number, number][] =>
  Array.from({ length: 8 }, (_, i) => {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
const HW = 10,
  HD = 6,
  MOAT = 1.35;

const court: Arena = {
  id: 'court',
  hw: HW,
  hd: HD,
  land: null,
  arm: null,
  doors: [],
  crates: [],
  spawns: ring(4.6),
  circles: [
    { k: 'pedestal', x: 0, z: 0, r: 0.6 },
    { k: 'fountain', x: -6.2, z: 0, r: 1.3 },
    { k: 'tree', x: 6.2, z: 0, r: 1.05 },
    { k: 'pillar', x: 4.2, z: -3.9, r: 0.45 },
    { k: 'pillar', x: -4.2, z: 3.9, r: 0.45 },
  ],
  boxes: [
    { k: 'hedge', x: -4.4, z: -3.5, hw: 1.2, hd: 0.42 },
    { k: 'hedge', x: 4.4, z: 3.5, hw: 1.2, hd: 0.42 },
    { k: 'hedge', x: 7.7, z: -3.5, hw: 0.42, hd: 1.15 },
    { k: 'hedge', x: -7.7, z: 3.5, hw: 0.42, hd: 1.15 },
  ],
};
const bridges: Arena = {
  id: 'bridges',
  hw: HW,
  hd: HD,
  arm: null,
  doors: [],
  crates: [],
  spawns: [
    [-2.2, -4.2],
    [3.8, -2.7],
    [2.2, 4.2],
    [-3.8, 2.7],
    [2.2, -4.2],
    [-3.8, -2.7],
    [-2.2, 4.2],
    [3.8, 2.7],
  ],
  land: {
    rects: [
      [-HW, -HD, HW, -MOAT],
      [-HW, MOAT, HW, HD],
      [-7.65, -MOAT, -5.15, MOAT],
      [5.15, -MOAT, 7.65, MOAT],
    ],
    discs: [[0, 0, 2.15]],
  },
  circles: [
    { k: 'pedestal', x: 0, z: 0, r: 0.55 },
    { k: 'pillar', x: -4.4, z: -4.1, r: 0.45 },
    { k: 'pillar', x: 4.4, z: -4.1, r: 0.45 },
    { k: 'pillar', x: -4.4, z: 4.1, r: 0.45 },
    { k: 'pillar', x: 4.4, z: 4.1, r: 0.45 },
    { k: 'barrel', x: 8.15, z: -3.7, r: 0.5 },
    { k: 'barrel', x: -8.15, z: 3.7, r: 0.5 },
  ],
  boxes: [
    { k: 'block', x: 0, z: -4.2, hw: 0.9, hd: 0.4 },
    { k: 'block', x: 0, z: 4.2, hw: 0.9, hd: 0.4 },
  ],
};
const market: Arena = {
  id: 'market',
  hw: HW,
  hd: HD,
  land: null,
  arm: { from: 0.7, len: 3.35, thick: 0.24, speed: 0.85 },
  spawns: ring(4.7),
  doors: [
    { x: -5.6, z: -HD, nx: 0, nz: 1, to: 1, tone: 0 },
    { x: HW, z: 3.1, nx: -1, nz: 0, to: 0, tone: 0 },
    { x: 5.6, z: -HD, nx: 0, nz: 1, to: 3, tone: 1 },
    { x: -HW, z: 3.1, nx: 1, nz: 0, to: 2, tone: 1 },
  ],
  circles: [
    { k: 'hub', x: 0, z: 0, r: 0.7 },
    { k: 'barrel', x: -3.6, z: -4.2, r: 0.5 },
    { k: 'barrel', x: 4, z: 4.2, r: 0.5 },
  ],
  boxes: [
    { k: 'cart', x: -6.7, z: -0.7, hw: 1, hd: 0.6 },
    { k: 'cart', x: 6.7, z: -0.7, hw: 1, hd: 0.6 },
  ],
  crates: [
    [-8.35, -0.7],
    [-9.42, -0.7],
    [8.35, -0.7],
    [9.42, -0.7],
    [-6.4, 1.1],
    [-6.4, 2.15],
    [6.4, 1.1],
    [6.4, -2.4],
    [3.4, -4.4],
    [4.45, -4.1],
    [-0.55, 5.1],
    [0.55, 5.1],
    [-4.2, 4.3],
  ],
};
export const ARENAS = [court, bridges, market];

/** Is this point on something you can stand on? `slack` widens the land a little. */
export function onLand(a: Arena, x: number, z: number, slack = 0) {
  const l = a.land;
  if (!l) return true;
  for (const r of l.rects)
    if (x > r[0] - slack && x < r[2] + slack && z > r[1] - slack && z < r[3] + slack) return true;
  for (const d of l.discs) if ((x - d[0]) ** 2 + (z - d[1]) ** 2 < (d[2] + slack) ** 2) return true;
  return false;
}
/** Distance from a point to the nearest fixed obstacle or outer wall; negative is inside. */
export function gap(a: Arena, x: number, z: number) {
  let g = Math.min(a.hw - Math.abs(x), a.hd - Math.abs(z));
  for (const c of a.circles) g = Math.min(g, Math.hypot(x - c.x, z - c.z) - c.r);
  for (const b of a.boxes) {
    const dx = Math.abs(x - b.x) - b.hw,
      dz = Math.abs(z - b.z) - b.hd;
    g = Math.min(g, dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz));
  }
  return g;
}
