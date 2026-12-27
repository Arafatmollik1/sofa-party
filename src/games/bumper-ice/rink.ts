import { T } from './tune';
/** 0 solid, 1 cracking (still holds), 2 sinking, 3 gone */
export interface Tile {
  i: number;
  x: number;
  z: number;
  poly: number[];
  state: 0 | 1 | 2 | 3;
  t: number;
  dropAt: number;
  last: boolean;
  tiltX: number;
  tiltZ: number;
}
export interface Spot {
  x: number;
  z: number;
}
const CELL = 0.125,
  GW = 240,
  GH = 160,
  OX = -(GW * CELL) / 2,
  OZ = -(GH * CELL) / 2;

export class Rink {
  readonly tiles: Tile[] = [];
  readonly spawns: Spot[] = [];
  readonly focus: Spot = { x: 0, z: 0 };
  /** Half width and depth of the ice. */
  readonly size = { x: 0, z: 0 };
  readonly radius: number;
  readonly islandX: number = 0;
  private grid = new Int16Array(GW * GH).fill(-1);

  constructor(
    readonly round: number,
    n: number,
    private random: () => number,
  ) {
    const kind = ((round - 1) % 5) + 1,
      base = T.rink + T.rinkPer * n;
    let R = base;
    const a0 = random() * 6.283,
      order = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = (random() * (i + 1)) | 0;
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const ring = (r: number) => {
      for (let i = 0; i < n; i++) {
        const a = a0 + (order[i]! / n) * Math.PI * 2;
        this.spawns.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
      }
    };
    if (kind === 4) {
      R = base * T.islands;
      const w = Math.sqrt(3) * T.hex,
        half = Math.round((R * 2) / w),
        cx = T.gap / 2 + (half * w) / 2;
      this.islandX = cx;
      for (const s of [-1, 1])
        this.patch(
          s * cx,
          half % 2 ? 0 : w / 2,
          (x, z) => Math.hypot(x, z * 1.02) < R - 0.35 && Math.abs(x) < cx - T.gap / 2 - w * 0.4,
        );
      const edge = (s: number) => {
        let e = 1e9;
        for (const t of this.tiles)
          if (Math.sign(t.x) === s && Math.abs(t.z) < 0.5)
            for (let k = 0; k < 12; k += 2) e = Math.min(e, Math.abs(t.poly[k]!));
        return e;
      };
      const l = -edge(-1),
        r = edge(1),
        bridge = this.tiles.length,
        m = 3;
      for (let k = 0; k < m; k++) {
        const x0 = l - 0.1 + ((r - l + 0.2) * k) / m,
          x1 = l - 0.1 + ((r - l + 0.2) * (k + 1)) / m,
          q = () => (random() - 0.5) * 0.12;
        this.add((x0 + x1) / 2, 0, [x0, -0.95 + q(), x1, -0.95 + q(), x1, 0.95 + q(), x0, 0.95 + q()]);
      }
      const doom = random() < 0.5 ? -1 : 1,
        isl = this.tiles.slice(0, bridge),
        away = isl.filter(t => Math.sign(t.x) === doom),
        stay = isl.filter(t => Math.sign(t.x) !== doom);
      this.tiles.slice(bridge).forEach((t, k) => (t.dropAt = T.bridgeAt + k * 0.18));
      this.focus.x = -doom * cx;
      this.focus.z = 0;
      this.stages(away, t => Math.abs(t.x) + Math.abs(t.z) * 0.35 + random() * 0.7, T.bridgeAt + 4.5, 5, 4.4);
      const rest = this.stages(
        stay,
        t =>
          Math.hypot(t.x - this.focus.x, t.z) + (Math.sign(t.x - this.focus.x) === doom ? -0.7 : 0.3) + random() * 0.4,
        T.bridgeAt + 24.5,
        2,
        5,
        T.lastTiles,
      );
      this.finale(rest);
      const side = [0, 0];
      for (let i = 0; i < n; i++) side[order[i]! % 2]!++;
      for (let i = 0; i < n; i++) {
        const s = order[i]! % 2,
          m2 = side[s]!,
          k = order[i]! >> 1,
          a = a0 + (k / m2) * Math.PI * 2,
          r2 = m2 === 1 ? 0 : R * 0.5;
        this.spawns.push({ x: (s ? 1 : -1) * cx + Math.cos(a) * r2, z: Math.sin(a) * r2 });
      }
    } else {
      if (kind === 5) R = base * T.small5;
      const hole = kind === 2 ? T.hole : 0;
      if (hole) R += 0.7;
      this.patch(0, 0, (x, z) => {
        const d = Math.hypot(x, z);
        return d < R - 0.3 && d >= hole;
      });
      const fa = random() * 6.283,
        fr = hole ? (R + hole) * 0.44 : R * 0.2 * random();
      this.focus.x = Math.cos(fa) * fr;
      this.focus.z = Math.sin(fa) * fr;
      this.finale(
        this.stages(
          this.tiles,
          t =>
            Math.hypot(t.x - this.focus.x, t.z - this.focus.z) +
            (hole ? 0.9 * Math.max(0, Math.hypot(t.x, t.z) - R * 0.6) : 0) +
            random() * 0.55,
          T.first,
          T.stages,
          T.stageGap,
          T.lastTiles,
        ),
      );
      ring(hole ? (R + hole) / 2 - 0.1 : R * (kind === 3 ? 0.6 : 0.52));
    }
    this.radius = R;
    for (const t of this.tiles)
      for (let k = 0; k < t.poly.length; k += 2) {
        this.size.x = Math.max(this.size.x, Math.abs(t.poly[k]!));
        this.size.z = Math.max(this.size.z, Math.abs(t.poly[k + 1]!));
      }
  }
  /** Drops the outermost tiles in stages and returns the ones left over. */
  private stages(list: Tile[], key: (t: Tile) => number, from: number, n: number, gap: number, keep = 0) {
    const s = list
        .map(t => ({ t, k: key(t) }))
        .sort((a, b) => b.k - a.k)
        .map(o => o.t),
      out = s.slice(0, Math.max(0, s.length - keep));
    out.forEach((t, i) => (t.dropAt = from + Math.floor((i / out.length) * n) * gap + this.random() * T.stagger));
    return s.slice(out.length);
  }
  private finale(rest: Tile[]) {
    rest.forEach((t, i) => {
      t.last = true;
      t.dropAt = T.last + i * T.lastGap;
    });
  }
  private patch(cx: number, shift: number, inside: (x: number, z: number) => boolean) {
    const s = T.hex,
      w = Math.sqrt(3) * s,
      jit = new Map<string, Spot>();
    for (let r = -8; r <= 8; r++)
      for (let q = -9; q <= 9; q++) {
        const x = (q + (r & 1) * 0.5) * w + shift,
          z = r * 1.5 * s;
        if (!inside(x, z)) continue;
        const poly: number[] = [];
        for (let k = 0; k < 6; k++) {
          const a = Math.PI / 6 + (k * Math.PI) / 3,
            px = x + Math.cos(a) * s,
            pz = z + Math.sin(a) * s,
            id = `${Math.round(px * 20)},${Math.round(pz * 20)}`;
          let j = jit.get(id);
          if (!j)
            jit.set(id, (j = { x: (this.random() - 0.5) * 2 * T.jitter, z: (this.random() - 0.5) * 2 * T.jitter }));
          poly.push(px + j.x + cx, pz + j.z);
        }
        this.add(x + cx, z, poly);
      }
  }
  private add(x: number, z: number, poly: number[]) {
    const i = this.tiles.length,
      a = this.random() * 6.283;
    this.tiles.push({
      i,
      x,
      z,
      poly,
      state: 0,
      t: 0,
      dropAt: 1e9,
      last: false,
      tiltX: Math.cos(a),
      tiltZ: Math.sin(a),
    });
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    const n = poly.length;
    for (let k = 0; k < n; k += 2) {
      x0 = Math.min(x0, poly[k]!);
      x1 = Math.max(x1, poly[k]!);
      z0 = Math.min(z0, poly[k + 1]!);
      z1 = Math.max(z1, poly[k + 1]!);
    }
    for (let gz = Math.floor((z0 - OZ) / CELL); gz <= (z1 - OZ) / CELL; gz++)
      for (let gx = Math.floor((x0 - OX) / CELL); gx <= (x1 - OX) / CELL; gx++) {
        if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) continue;
        const px = OX + (gx + 0.5) * CELL,
          pz = OZ + (gz + 0.5) * CELL;
        let ok = false;
        for (let k = 0, j = n - 2; k < n; j = k, k += 2) {
          const zi = poly[k + 1]!,
            zj = poly[j + 1]!;
          if (zi > pz !== zj > pz && px < ((poly[j]! - poly[k]!) * (pz - zi)) / (zj - zi) + poly[k]!) ok = !ok;
        }
        if (ok) this.grid[gz * GW + gx] = i;
      }
  }
  at(x: number, z: number): Tile | null {
    const gx = Math.floor((x - OX) / CELL),
      gz = Math.floor((z - OZ) / CELL);
    if (gx < 0 || gz < 0 || gx >= GW || gz >= GH) return null;
    const k = this.grid[gz * GW + gx]!;
    return k < 0 ? null : this.tiles[k]!;
  }
  holds(x: number, z: number) {
    const t = this.at(x, z);
    return !!t && t.state < 2;
  }
  solid(x: number, z: number) {
    const t = this.at(x, z);
    return !!t && t.state === 0;
  }
  /** 0..1: how much of the surroundings is solid ice. */
  room(x: number, z: number, r = 1.05) {
    let n = 0;
    for (let k = 0; k < 8; k++) if (this.solid(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r)) n++;
    return n / 8;
  }
  count() {
    let n = 0;
    for (const t of this.tiles) if (t.state < 2) n++;
    return n;
  }
}
