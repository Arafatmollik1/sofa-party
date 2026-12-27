import { gap, onLand, type Arena } from './arenas';
import { T } from './tuning';
const S = 0.5,
  DOOR = 70,
  STEPS = [
    [1, 0, 10],
    [-1, 0, 10],
    [0, 1, 10],
    [0, -1, 10],
    [1, 1, 14],
    [1, -1, 14],
    [-1, 1, 14],
    [-1, -1, 14],
  ] as const;
/** Walking cost from every cell to the source (20 is one metre) and the next cell on the way there. */
export class Field {
  d: Int32Array;
  next: Int16Array;
  constructor(n: number) {
    this.d = new Int32Array(n);
    this.next = new Int16Array(n);
  }
}

/** A small grid with Dijkstra on top. One field answers "how far" and "which way" for the whole arena. */
export class Nav {
  readonly w: number;
  readonly h: number;
  readonly n: number;
  readonly block: Uint8Array;
  readonly cost: Uint8Array;
  readonly link: Int16Array;
  readonly near: Int16Array;
  /** Cells with room around them, away from hazards: good places for a crown. */
  readonly open: number[] = [];
  readonly free: number[] = [];
  private heapC: Int32Array;
  private heapK: Int32Array;
  private size = 0;
  constructor(readonly a: Arena) {
    const w = (this.w = Math.round((a.hw * 2) / S)),
      h = (this.h = Math.round((a.hd * 2) / S)),
      n = (this.n = w * h);
    this.block = new Uint8Array(n);
    this.cost = new Uint8Array(n);
    this.link = new Int16Array(n).fill(-1);
    this.near = new Int16Array(n).fill(-1);
    this.heapC = new Int32Array(n * 10);
    this.heapK = new Int32Array(n * 10);
    const wet = (x: number, z: number, m: number) =>
      !onLand(a, x - m, z) || !onLand(a, x + m, z) || !onLand(a, x, z - m) || !onLand(a, x, z + m);
    for (let i = 0; i < n; i++) {
      const x = this.x(i),
        z = this.z(i),
        g = gap(a, x, z),
        r = Math.hypot(x, z),
        swept = !!a.arm && r < a.arm.len + T.radius;
      if (g < T.radius + 0.05 || wet(x, z, 0.3)) this.block[i] = 1;
      else this.cost[i] = (g < T.radius + 0.4 || wet(x, z, 0.65) ? 5 : 0) + (swept ? 4 : 0);
      if (
        !this.block[i] &&
        g > 1.05 &&
        !wet(x, z, 1) &&
        !swept &&
        a.crates.every(c => Math.hypot(c[0] - x, c[1] - z) > 1.2)
      )
        this.open.push(i);
    }
    for (let i = 0; i < n; i++) {
      let best = 1e9;
      for (let j = 0; j < n; j++)
        if (!this.block[j]) {
          const d = (this.x(i) - this.x(j)) ** 2 + (this.z(i) - this.z(j)) ** 2;
          if (d < best) {
            best = d;
            this.near[i] = j;
          }
        }
    }
    for (const d of a.doors) {
      const o = a.doors[d.to]!;
      this.link[this.at(d.x + d.nx * 0.8, d.z + d.nz * 0.8)] = this.at(o.x + o.nx * 0.8, o.z + o.nz * 0.8);
    }
    const f = new Field(n);
    this.fill(f, [this.at(a.spawns[0]![0], a.spawns[0]![1])]);
    const ok = (i: number) => f.d[i]! < 1e8;
    for (let i = 0; i < n; i++) if (!this.block[i] && ok(i)) this.free.push(i);
    this.open = this.open.filter(ok);
  }
  x(i: number) {
    return ((i % this.w) + 0.5) * S - this.a.hw;
  }
  z(i: number) {
    return (((i / this.w) | 0) + 0.5) * S - this.a.hd;
  }
  raw(x: number, z: number) {
    const cx = Math.max(0, Math.min(this.w - 1, Math.floor((x + this.a.hw) / S))),
      cz = Math.max(0, Math.min(this.h - 1, Math.floor((z + this.a.hd) / S)));
    return cz * this.w + cx;
  }
  /** Nearest walkable cell. */
  at(x: number, z: number) {
    return this.near[this.raw(x, z)]!;
  }
  /** Can someone run straight from one point to the other? */
  clear(x0: number, z0: number, x1: number, z1: number) {
    const d = Math.hypot(x1 - x0, z1 - z0),
      k = Math.ceil(d / 0.25);
    for (let i = 1; i <= k; i++)
      if (this.block[this.raw(x0 + ((x1 - x0) * i) / k, z0 + ((z1 - z0) * i) / k)]) return false;
    return true;
  }
  private push(k: number, c: number) {
    const H = this.heapC,
      K = this.heapK;
    let i = this.size++;
    while (i) {
      const p = (i - 1) >> 1;
      if (K[p]! <= k) break;
      H[i] = H[p]!;
      K[i] = K[p]!;
      i = p;
    }
    H[i] = c;
    K[i] = k;
  }
  private pop() {
    const H = this.heapC,
      K = this.heapK,
      top = H[0]!,
      n = --this.size,
      k = K[n]!,
      c = H[n]!;
    let i = 0;
    for (;;) {
      let j = i * 2 + 1;
      if (j >= n) break;
      if (j + 1 < n && K[j + 1]! < K[j]!) j++;
      if (K[j]! >= k) break;
      H[i] = H[j]!;
      K[i] = K[j]!;
      i = j;
    }
    H[i] = c;
    K[i] = k;
    return top;
  }
  fill(f: Field, from: readonly number[], late?: readonly number[], count = from.length) {
    const { d, next } = f,
      w = this.w;
    d.fill(1e9);
    next.fill(-1);
    this.size = 0;
    for (let i = 0; i < count; i++) {
      const c = from[i]!,
        k = late ? late[i]! : 0;
      if (k < d[c]!) {
        d[c] = k;
        this.push(k, c);
      }
    }
    while (this.size) {
      const k = this.heapK[0]!,
        c = this.pop();
      if (k > d[c]!) continue;
      const cx = c % w,
        cz = (c / w) | 0;
      for (let s = 0; s < 8; s++) {
        const [dx, dz, len] = STEPS[s]!,
          nx = cx + dx,
          nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= w || nz >= this.h) continue;
        const o = nz * w + nx;
        if (this.block[o] || (dx && dz && (this.block[c + dx] || this.block[c + dz * w]))) continue;
        const e = k + len + this.cost[o]!;
        if (e < d[o]!) {
          d[o] = e;
          next[o] = c;
          this.push(e, o);
        }
      }
      const l = this.link[c]!;
      if (l >= 0 && k + DOOR < d[l]!) {
        d[l] = k + DOOR;
        next[l] = c;
        this.push(k + DOOR, l);
      }
    }
  }
}
