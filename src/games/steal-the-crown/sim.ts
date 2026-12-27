import type { PadState } from '../../shared/types';
import { onLand, type Arena } from './arenas';
import { Nav } from './nav';
import { T } from './tuning';

export interface Body {
  readonly i: number;
  x: number;
  z: number;
  px: number;
  pz: number; // now, and one step ago for smooth drawing
  vx: number;
  vz: number;
  kx: number;
  kz: number; // own movement, and being thrown
  hx: number;
  hz: number;
  run: number; // heading, and how fast the player wants to go
  dash: number;
  dx: number;
  dz: number;
  cd: number;
  buf: number;
  hit: number;
  stun: number;
  prot: number;
  safe: number;
  out: number;
  wet: number;
  armRest: number;
  doorRest: number;
  push: number;
  lx: number;
  lz: number; // last solid ground
  score: number;
  wins: number;
}
export interface Crate {
  x: number;
  z: number;
  hx: number;
  hz: number;
  gone: number;
  turn: number;
}
export interface Crown {
  s: 'stand' | 'loose' | 'air' | 'held';
  by: number;
  x: number;
  z: number;
  fx: number;
  fz: number;
  t: number;
  dur: number;
  idle: number;
}
/** Things worth showing or hearing. The rules never depend on them. */
export interface Events {
  dash(i: number): void;
  steal(i: number, from: number): void;
  grab(i: number): void;
  bump(i: number, j: number, soft: boolean): void;
  parry(i: number, j: number): void;
  clang(i: number, j: number): void;
  arm(i: number): void;
  splash(i: number): void;
  back(i: number): void;
  drop(): void;
  hop(): void;
  smash(c: number): void;
  crate(c: number): void;
  door(i: number, from: number, to: number): void;
  lead(i: number, first: boolean): void;
  second(left: number): void;
  end(): void;
}
export interface Input {
  pad(i: number): PadState;
  tap(i: number): boolean;
  random(): number;
}

export class Sim {
  readonly p: Body[];
  readonly nav: Nav;
  readonly crates: Crate[];
  n = 0;
  t = 0;
  over = false;
  arm = 0;
  lead = -1;
  readonly crown: Crown = { s: 'stand', by: -1, x: 0, z: 0, fx: 0, fz: 0, t: 0, dur: 1, idle: 0 };
  constructor(
    readonly a: Arena,
    count: number,
    private io: Input,
    private ev: Events,
  ) {
    this.nav = new Nav(a);
    const at = a.spawns.map((_, i) => i);
    for (let i = at.length - 1; i > 0; i--) {
      const j = (io.random() * (i + 1)) | 0;
      [at[i], at[j]] = [at[j]!, at[i]!];
    }
    this.p = Array.from({ length: count }, (_, i) => {
      const [x, z] = a.spawns[at[i]!]!,
        d = Math.hypot(x, z);
      return {
        i,
        x,
        z,
        px: x,
        pz: z,
        vx: 0,
        vz: 0,
        kx: 0,
        kz: 0,
        hx: -x / d,
        hz: -z / d,
        run: 0,
        dash: 0,
        dx: 0,
        dz: 0,
        cd: 0,
        buf: 0,
        hit: 0,
        stun: 0,
        prot: 0,
        safe: 0,
        out: 0,
        wet: 0,
        armRest: 0,
        doorRest: 0,
        push: 0,
        lx: x,
        lz: z,
        score: 0,
        wins: 0,
      };
    });
    this.crates = a.crates.map(([x, z], i) => ({ x, z, hx: x, hz: z, gone: 0, turn: ((i * 37) % 11) * 0.03 - 0.15 }));
    this.arm = io.random() * Math.PI;
  }
  get left() {
    return Math.max(0, T.time - this.t);
  }
  get wearer() {
    return this.crown.s === 'held' ? this.crown.by : -1;
  }

  step(dt: number) {
    const P = this.p,
      a = this.a,
      was = Math.ceil(this.left);
    this.n++;
    if (!this.over) this.t += dt;
    for (const b of P) this.drive(b, dt);
    if (a.arm) this.sweep(dt);
    this.apart();
    if (this.crates.length) this.boxes(dt);
    for (const b of P) if (b.out <= 0) this.solid(b, T.radius);
    if (this.over) return;
    this.hits();
    for (const b of P)
      if (b.out <= 0) {
        if (a.doors.length) this.doors(b);
        if (a.land) this.water(b, dt);
      }
    this.hold(dt);
    const now = Math.ceil(this.left);
    if (now !== was) this.ev.second(now);
    if (this.left <= 0) {
      this.over = true;
      this.ev.end();
    }
  }
  private drive(b: Body, dt: number) {
    b.px = b.x;
    b.pz = b.z;
    const pad = this.io.pad(b.i),
      tap = this.io.tap(b.i);
    if (tap) b.buf = T.buffer + 1e-6;
    b.cd -= dt;
    b.prot -= dt;
    b.safe -= dt;
    b.armRest -= dt;
    b.doorRest -= dt;
    b.push -= dt;
    if (b.out > 0) {
      b.buf = 0;
      if ((b.out -= dt) <= 0) this.revive(b);
      return;
    }
    let x = pad.x,
      z = pad.y,
      m = Math.hypot(x, z);
    if (m < 0.1 || this.over) x = z = m = 0;
    else {
      x /= m;
      z /= m;
      m = Math.min(1, m / 0.7);
    }
    if (b.stun > 0) {
      b.stun -= dt;
      m = 0;
    } else if (m) {
      b.hx = x;
      b.hz = z;
    }
    if (b.buf > 0) {
      if (b.cd <= 0 && b.stun <= 0 && !this.over) this.dash(b);
      b.buf -= dt;
    }
    b.run = m;
    const top = T.run * (this.wearer === b.i ? T.wearer : 1);
    if (b.dash > 0) {
      b.dash -= dt;
      const v = b.dash > 0 ? T.dashDist / T.dashTime : top * m;
      b.vx = b.dx * v;
      b.vz = b.dz * v;
      b.hx = b.dx;
      b.hz = b.dz;
    } else if (b.push > 0) {
      b.vx = b.hx * T.run;
      b.vz = b.hz * T.run;
    } else {
      const ex = x * top * m - b.vx,
        ez = z * top * m - b.vz,
        e = Math.hypot(ex, ez),
        r = (T.run / (m ? T.accel : T.stop)) * dt;
      if (e <= r) {
        b.vx += ex;
        b.vz += ez;
      } else {
        b.vx += (ex / e) * r;
        b.vz += (ez / e) * r;
      }
    }
    b.x += (b.vx + b.kx) * dt;
    b.z += (b.vz + b.kz) * dt;
    const f = Math.exp(-T.knockFade * dt);
    b.kx *= f;
    b.kz *= f;
  }
  private dash(b: Body) {
    b.buf = 0;
    b.dash = T.dashTime + 1e-6;
    b.dx = b.hx;
    b.dz = b.hz;
    b.cd = T.dashCd;
    b.hit = 0;
    this.ev.dash(b.i);
  }
  private throwAway(b: Body, x: number, z: number, v: number) {
    const d = Math.hypot(x, z) || 1;
    b.kx = (x / d) * v;
    b.kz = (z / d) * v;
    b.dash = 0;
  }

  private apart() {
    const P = this.p,
      R = T.radius * 2;
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length; j++) {
        const a = P[i]!,
          b = P[j]!;
        if (a.out > 0 || b.out > 0) continue;
        let x = b.x - a.x,
          z = b.z - a.z,
          d = Math.hypot(x, z);
        if (d >= R) continue;
        if (d < 1e-4) {
          x = 1;
          z = 0;
          d = 1;
        }
        const k = (R - Math.min(R, d)) / 2 / d;
        a.x -= x * k;
        a.z -= z * k;
        b.x += x * k;
        b.z += z * k;
      }
  }
  /** Pushes a circle out of walls and obstacles. Repeats because leaving one can enter another. */
  private solid(b: { x: number; z: number }, r: number) {
    const a = this.a;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const c of a.circles) {
        let x = b.x - c.x,
          z = b.z - c.z,
          d = Math.hypot(x, z);
        const R = r + c.r;
        if (d >= R - 1e-6) continue;
        if (d < 1e-4) {
          x = 0;
          z = 1;
          d = 1;
        }
        b.x = c.x + (x / d) * R;
        b.z = c.z + (z / d) * R;
        moved = true;
      }
      for (const c of a.boxes) {
        const x = b.x - c.x,
          z = b.z - c.z,
          qx = Math.max(-c.hw, Math.min(c.hw, x)),
          qz = Math.max(-c.hd, Math.min(c.hd, z)),
          ex = x - qx,
          ez = z - qz,
          d = Math.hypot(ex, ez);
        if (d >= r - 1e-6) continue;
        moved = true;
        if (d > 1e-5) {
          b.x = c.x + qx + (ex / d) * r;
          b.z = c.z + qz + (ez / d) * r;
        } else if (c.hw - Math.abs(x) < c.hd - Math.abs(z)) b.x = c.x + (x < 0 ? -1 : 1) * (c.hw + r);
        else b.z = c.z + (z < 0 ? -1 : 1) * (c.hd + r);
      }
      b.x = Math.max(r - a.hw, Math.min(a.hw - r, b.x));
      b.z = Math.max(r - a.hd, Math.min(a.hd - r, b.z));
      if (!moved) break;
    }
  }
  private boxes(dt: number) {
    const C = this.crates,
      P = this.p,
      r = T.crateR;
    for (let k = 0; k < C.length; k++) {
      const c = C[k]!;
      if (c.gone > 0) {
        c.gone -= dt;
        if (c.gone > 0) continue;
        if (
          P.some(b => b.out <= 0 && Math.hypot(b.x - c.hx, b.z - c.hz) < 1.6) ||
          C.some(o => o !== c && o.gone <= 0 && Math.hypot(o.x - c.hx, o.z - c.hz) < 1.02) ||
          (this.crown.s !== 'held' && Math.hypot(this.crown.x - c.hx, this.crown.z - c.hz) < 1.4)
        ) {
          c.gone = 0.4;
          continue;
        }
        c.x = c.hx;
        c.z = c.hz;
        this.ev.crate(k);
      }
      for (const b of P) {
        const x = c.x - b.x,
          z = c.z - b.z,
          d = Math.hypot(x, z) || 1,
          o = r + T.radius - d;
        if (b.out > 0 || o <= -0.06) continue;
        if (b.dash > 0 && (x * b.dx + z * b.dz) / d > 0.3 && !this.over) {
          c.gone = T.crateBack;
          this.ev.smash(k);
          break;
        }
        if (o <= 0) continue;
        c.x += (x / d) * o * T.crateShare;
        c.z += (z / d) * o * T.crateShare;
        b.x -= (x / d) * o * (1 - T.crateShare);
        b.z -= (z / d) * o * (1 - T.crateShare);
        c.turn += ((x * b.vz - z * b.vx) / T.run) * 0.02;
      }
    }
    for (let i = 0; i < C.length; i++) {
      const c = C[i]!;
      if (c.gone > 0) continue;
      for (let j = i + 1; j < C.length; j++) {
        const o = C[j]!;
        if (o.gone > 0) continue;
        const x = o.x - c.x,
          z = o.z - c.z,
          d = Math.hypot(x, z) || 1,
          e = (r * 2 - d) / 2;
        if (e > 0) {
          c.x -= (x / d) * e;
          c.z -= (z / d) * e;
          o.x += (x / d) * e;
          o.z += (z / d) * e;
        }
      }
      this.solid(c, r);
    }
    for (const c of C)
      if (c.gone <= 0)
        for (const b of P) {
          if (b.out > 0) continue;
          const x = b.x - c.x,
            z = b.z - c.z,
            d = Math.hypot(x, z) || 1,
            e = r + T.radius - d;
          if (e > 0) {
            b.x += (x / d) * e;
            b.z += (z / d) * e;
          }
        }
  }
  private sweep(dt: number) {
    const m = this.a.arm!;
    this.arm += m.speed * dt;
    const c = Math.cos(this.arm),
      s = Math.sin(this.arm);
    const side = (x: number, z: number, r: number) => {
      const along = Math.abs(x * c + z * s),
        across = (z * c - x * s) * (x * c + z * s < 0 ? -1 : 1);
      return along > m.from && along < m.len + r * 0.6 && Math.abs(across) < m.thick + r ? across : null;
    };
    for (const b of this.p) {
      if (b.out > 0) continue;
      const w = side(b.x, b.z, T.radius);
      if (w === null) continue;
      const sg = b.x * c + b.z * s < 0 ? -1 : 1,
        nx = -s * sg,
        nz = c * sg; // the way this arm is moving
      if (w >= 0) {
        if (b.armRest > 0 || this.over) continue;
        const d = Math.hypot(b.x, b.z) || 1;
        b.armRest = T.armRest;
        b.stun = Math.max(b.stun, T.armStun);
        b.prot = Math.max(b.prot, T.armRest);
        this.throwAway(b, nx + (b.x / d) * 0.55, nz + (b.z / d) * 0.55, T.armKnock);
        this.ev.arm(b.i);
        if (this.wearer === b.i) this.drop(b, b.x + nx * 2 + b.x / d, b.z + nz * 2 + b.z / d);
      } else {
        const o = m.thick + T.radius + w;
        b.x -= nx * o;
        b.z -= nz * o;
      }
    }
    for (const k of this.crates) {
      if (k.gone > 0) continue;
      const w = side(k.x, k.z, T.crateR);
      if (w === null) continue;
      const sg = k.x * c + k.z * s < 0 ? -1 : 1,
        o = (m.thick + T.crateR - Math.abs(w)) * (w >= 0 ? sg : -sg);
      k.x -= s * o;
      k.z += c * o;
      k.turn += dt;
    }
  }

  private hits() {
    const P = this.p,
      n = P.length;
    for (let q = 0; q < n; q++) {
      // start somewhere else every step, so no seat always wins a tie
      const a = P[(q + this.n) % n]!;
      if (a.dash <= 0 || a.out > 0) continue;
      for (let r = 1; r < n && a.dash > 0; r++) {
        const b = P[(a.i + r) % n]!;
        if (b.out > 0 || a.hit & (1 << b.i)) continue;
        const x = b.x - a.x,
          z = b.z - a.z,
          d = Math.hypot(x, z) || 1;
        if (d > T.radius * 2 + T.reach || (x * a.dx + z * a.dz) / d < 0.3) continue;
        a.hit |= 1 << b.i;
        this.strike(a, b, x / d, z / d);
      }
    }
  }
  private strike(a: Body, b: Body, x: number, z: number) {
    const w = this.wearer,
      facing = b.dash > 0 && -(x * b.dx + z * b.dz) > 0.3;
    if (b.i === w) {
      if (facing) {
        this.throwAway(a, -x, -z, T.wearerKnock);
        a.stun = T.wearerStun;
        a.prot = T.bumpProt;
        b.hit |= 1 << a.i;
        this.ev.parry(b.i, a.i);
        return;
      }
      if (b.safe > 0) {
        this.throwAway(a, -x, -z, T.bumpKnock * 0.7);
        this.ev.clang(a.i, b.i);
        return;
      }
      this.crown.by = a.i;
      a.safe = T.crownSafe;
      a.wins++;
      b.stun = T.stealStun;
      b.prot = T.stealProt;
      this.throwAway(b, x, z, T.stealKnock);
      a.dash = 0;
      this.ev.steal(a.i, b.i);
      return;
    }
    if (a.i === w) {
      this.throwAway(b, x, z, T.wearerKnock);
      if (b.prot <= 0) {
        b.stun = T.wearerStun;
        b.prot = T.bumpProt;
      }
      this.ev.parry(a.i, b.i);
      return;
    } // the wearer keeps going
    const soft = b.prot > 0;
    this.throwAway(b, x, z, soft ? T.bumpKnock * 0.4 : T.bumpKnock);
    if (!soft) {
      b.stun = T.bumpStun;
      b.prot = T.bumpProt;
    }
    a.dash = 0;
    if (facing) {
      this.throwAway(a, -x, -z, T.bumpKnock);
      a.stun = T.bumpStun;
      a.prot = T.bumpProt;
      b.hit |= 1 << a.i;
    } else {
      a.kx = -x * 2.5;
      a.kz = -z * 2.5;
    }
    this.ev.bump(a.i, b.i, soft);
  }
  private doors(b: Body) {
    if (b.doorRest > 0) return;
    const D = this.a.doors;
    for (let k = 0; k < D.length; k++) {
      const d = D[k]!,
        x = b.x - d.x,
        z = b.z - d.z,
        out = x * d.nx + z * d.nz,
        side = Math.abs(x * d.nz - z * d.nx);
      if (out > T.radius + 0.12 || side > T.doorHalf || b.hx * d.nx + b.hz * d.nz > -0.35 || (!b.run && b.dash <= 0))
        continue;
      const o = D[d.to]!;
      b.x = b.px = o.x + o.nx * (T.radius + 0.15);
      b.z = b.pz = o.z + o.nz * (T.radius + 0.15);
      b.hx = o.nx;
      b.hz = o.nz;
      b.vx = o.nx * T.run;
      b.vz = o.nz * T.run;
      b.kx = b.kz = 0;
      b.doorRest = T.doorRest;
      b.push = T.doorPush;
      if (b.dash > 0) {
        b.dx = o.nx;
        b.dz = o.nz;
      }
      this.ev.door(b.i, k, d.to);
      return;
    }
  }
  private water(b: Body, dt: number) {
    if (onLand(this.a, b.x, b.z, T.edge)) {
      b.wet = 0;
      if (onLand(this.a, b.x, b.z)) {
        b.lx = b.x;
        b.lz = b.z;
      }
      return;
    }
    if (b.dash > 0 || (b.wet += dt) < T.coyote) return;
    b.out = T.respawn;
    b.wet = b.dash = b.stun = 0;
    b.vx = b.vz = b.kx = b.kz = 0;
    this.ev.splash(b.i);
    if (this.wearer === b.i) this.drop(b, b.lx + (b.lx - b.x) * 3, b.lz + Math.sign(b.lz) * 1.6);
  }
  private revive(b: Body) {
    let best = -1e9,
      at = this.a.spawns[0]!;
    for (const s of this.a.spawns) {
      let v = -Math.hypot(s[0] - b.lx, s[1] - b.lz);
      for (const o of this.p) if (o !== b && o.out <= 0 && Math.hypot(o.x - s[0], o.z - s[1]) < 1.3) v -= 9;
      if (v > best) {
        best = v;
        at = s;
      }
    }
    b.x = b.px = b.lx = at[0];
    b.z = b.pz = b.lz = at[1];
    b.out = 0;
    b.prot = T.respawnProt;
    b.hx = -at[0] / 5;
    b.hz = -at[1] / 5;
    const d = Math.hypot(b.hx, b.hz) || 1;
    b.hx /= d;
    b.hz /= d;
    this.ev.back(b.i);
  }

  /* ---- the crown ---- */
  private fly(x: number, z: number, dur: number) {
    const c = this.crown;
    c.fx = c.x;
    c.fz = c.z;
    c.x = x;
    c.z = z;
    c.s = 'air';
    c.by = -1;
    c.t = 0;
    c.dur = dur;
  }
  /** Knocked off: lands in the open place closest to where it was thrown. */
  private drop(b: Body, x: number, z: number) {
    let best = 1e9,
      at = this.nav.open[0]!;
    for (const o of this.nav.open) {
      const ox = this.nav.x(o),
        oz = this.nav.z(o);
      let d = Math.hypot(ox - x, oz - z);
      for (const c of this.crates) if (c.gone <= 0 && Math.hypot(c.x - ox, c.z - oz) < 1) d += 5;
      if (d < best) {
        best = d;
        at = o;
      }
    }
    this.crown.x = b.x;
    this.crown.z = b.z;
    this.fly(this.nav.x(at), this.nav.z(at), T.crownFlight);
    this.crown.idle = 0;
    this.ev.drop();
  }
  private hop() {
    const c = this.crown,
      O = this.nav.open;
    let best = -1,
      at = O[0]!;
    for (let k = 0; k < 12; k++) {
      const o = O[(this.io.random() * O.length) | 0]!,
        x = this.nav.x(o),
        z = this.nav.z(o),
        d = Math.hypot(x - c.x, z - c.z);
      let v = Math.min(d, 6);
      for (const b of this.crates) if (b.gone <= 0 && Math.hypot(b.x - x, b.z - z) < 1) v -= 6;
      if (v > best) {
        best = v;
        at = o;
      }
    }
    this.fly(this.nav.x(at), this.nav.z(at), T.crownFlight * 1.4);
    c.idle = 0;
    this.ev.hop();
  }
  private hold(dt: number) {
    const c = this.crown,
      P = this.p,
      n = P.length;
    if (c.s === 'held') {
      const b = P[c.by]!;
      c.x = b.x;
      c.z = b.z;
      b.score += dt * (this.left <= T.double ? 2 : 1);
      const l = this.lead;
      if (l !== b.i && (l < 0 || b.score > P[l]!.score + 0.05)) {
        this.lead = b.i;
        this.ev.lead(b.i, l < 0);
      }
      return;
    }
    if (c.s === 'air') {
      if ((c.t += dt) < c.dur) return;
      c.s = 'loose';
    }
    const r = c.s === 'stand' ? T.grabHigh : T.grab;
    for (let q = 0; q < n; q++) {
      const b = P[(q + this.n) % n]!;
      if (b.out > 0 || b.stun > 0 || Math.hypot(b.x - c.x, b.z - c.z) > r) continue;
      c.s = 'held';
      c.by = b.i;
      c.idle = 0;
      b.safe = T.crownSafe;
      this.ev.grab(b.i);
      return;
    }
    if ((c.idle += dt) >= T.crownIdle) this.hop();
  }
  /** Best first. Players who show the same number tie. */
  order(): number[][] {
    const v = (b: Body) => Math.round(b.score * 10),
      s = this.p.slice().sort((a, b) => v(b) - v(a)),
      out: number[][] = [];
    for (const b of s) {
      const g = out[out.length - 1];
      if (g && v(this.p[g[0]!]!) === v(b)) g.push(b.i);
      else out.push([b.i]);
    }
    return out;
  }
}
