import type { PadState } from '../../shared/types';
import { GUNS, T, type Arena, type Bonus, type Gun, type GunSpec } from './tune';

export interface Body {
  readonly i: number;
  x: number;
  z: number;
  px: number;
  pz: number; // now, and one step ago for smooth drawing
  vx: number;
  vz: number;
  kx: number;
  kz: number; // own movement, and being knocked
  hx: number;
  hz: number; // heading, which is also where the shots go
  hp: number;
  cd: number;
  buf: number;
  gun: Gun;
  ammo: number;
  gunT: number;
  out: number;
  shield: number;
  kills: number;
}
export interface Rock {
  readonly i: number;
  readonly r: number;
  readonly speed: number;
  readonly fixed: boolean;
  x: number;
  z: number;
  px: number;
  pz: number;
  vx: number;
  vz: number;
  hp: number;
  gone: number;
  fall: number;
  a: number;
}
export interface Shot {
  on: boolean;
  by: number;
  gun: Gun;
  x: number;
  z: number;
  px: number;
  pz: number;
  vx: number;
  vz: number;
  r: number;
  dmg: number;
  hops: number;
  left: number;
}
export interface Item {
  readonly i: number;
  on: boolean;
  kind: Bonus;
  x: number;
  z: number;
  fall: number;
  left: number;
}
/** Things worth showing or hearing. The rules never depend on them. */
export interface Events {
  shoot(i: number, gun: Gun): void;
  hit(i: number, by: number, dmg: number): void;
  down(i: number, by: number): void;
  block(i: number): void;
  back(i: number): void;
  hop(x: number, z: number): void;
  fizz(x: number, z: number, by: number): void;
  chip(k: number, x: number, z: number): void;
  smash(k: number): void;
  land(k: number): void;
  bonus(k: number, first: boolean): void;
  take(i: number, kind: Bonus, k: number): void;
  empty(i: number): void;
  lead(i: number): void;
  second(left: number): void;
  extra(): void;
  end(): void;
}
export interface Input {
  pad(i: number): PadState;
  tap(i: number): boolean;
  bot(i: number): boolean;
  random(): number;
}
const BAG: Bonus[] = ['rapid', 'triple', 'big', 'bounce', 'heart'],
  SHOTS = 160;
export const SPAWNS: [number, number][] = Array.from({ length: 8 }, (_, i) => {
  const a = Math.PI / 8 + (i * Math.PI) / 4;
  return [Math.cos(a) * 8.6, Math.sin(a) * 4.8];
});

export class Sim {
  readonly p: Body[];
  readonly rocks: Rock[];
  readonly shots: Shot[];
  readonly items: Item[];
  n = 0;
  t = 0;
  over = false;
  extra = false;
  lead = -1;
  private bag: Bonus[] = [];
  private next = T.first;
  private waves = 0;
  constructor(
    readonly a: Arena,
    count: number,
    private io: Input,
    private ev: Events,
  ) {
    const at = SPAWNS.map((_, i) => i);
    for (let i = at.length - 1; i > 0; i--) {
      const j = (io.random() * (i + 1)) | 0;
      [at[i], at[j]] = [at[j]!, at[i]!];
    }
    this.p = Array.from({ length: count }, (_, i) => {
      const [x, z] = SPAWNS[at[i]!]!,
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
        hp: T.life,
        cd: 0,
        buf: 0,
        gun: 'pistol' as Gun,
        ammo: Infinity,
        gunT: 0,
        out: 0,
        shield: 0,
        kills: 0,
      };
    });
    const rock = (i: number, r: number, speed: number, fixed: boolean, x: number, z: number): Rock => ({
      i,
      r,
      speed,
      fixed,
      x,
      z,
      px: x,
      pz: z,
      vx: 0,
      vz: 0,
      hp: T.rockLife,
      gone: 0,
      fall: 0,
      a: 0,
    });
    this.rocks = a.fixed.map(([x, z, r], i) => rock(i, r, 0, true, x, z));
    a.rocks.forEach(([r, v], k) => {
      const o = rock(this.rocks.length, r, v, false, 0, 0);
      if (a.orbit) {
        o.a = (k / a.rocks.length) * Math.PI * 2;
        o.x = o.px = Math.cos(o.a) * 5.4;
        o.z = o.pz = Math.sin(o.a) * 3;
      } else {
        this.spot(o, 1.9);
        this.push(o);
      }
      this.rocks.push(o);
    });
    this.shots = Array.from({ length: SHOTS }, () => ({
      on: false,
      by: 0,
      gun: 'pistol' as Gun,
      x: 0,
      z: 0,
      px: 0,
      pz: 0,
      vx: 0,
      vz: 0,
      r: 0,
      dmg: 0,
      hops: 0,
      left: 0,
    }));
    this.items = Array.from({ length: 5 }, (_, i) => ({
      i,
      on: false,
      kind: 'heart' as Bonus,
      x: 0,
      z: 0,
      fall: 0,
      left: 0,
    }));
  }
  get left() {
    return Math.max(0, T.time - this.t);
  }
  solid(k: Rock) {
    return k.gone <= 0 && k.fall <= 0;
  }

  step(dt: number) {
    const was = Math.ceil(this.left);
    this.n++;
    if (!this.over) this.t += dt;
    for (const b of this.p) this.drive(b, dt);
    this.drift(dt);
    this.apart();
    for (const b of this.p) if (b.out <= 0) this.free(b);
    this.fly(dt);
    if (this.over) return;
    this.bonuses(dt);
    const now = Math.ceil(this.left);
    if (now !== was) this.ev.second(now);
    if (this.left > 0) return;
    const tied = this.order()[0]!.length > 1;
    if (tied && !this.extra) {
      this.extra = true;
      this.ev.extra();
    } else if (!tied || this.t > T.time + T.extra) {
      this.over = true;
      this.ev.end();
    }
  }

  /* ---- players ---- */
  private drive(b: Body, dt: number) {
    b.px = b.x;
    b.pz = b.z;
    const pad = this.io.pad(b.i),
      tap = this.io.tap(b.i);
    b.cd -= dt;
    b.shield -= dt;
    b.buf -= dt;
    if (tap) b.buf = T.buffer;
    if (b.out > 0) {
      b.buf = 0;
      if (!this.over && (b.out -= dt) <= 0) this.revive(b);
      return;
    }
    if (b.gun !== 'pistol' && (b.gunT -= dt) <= 0) this.basic(b);
    const m = this.over ? 0 : Math.hypot(pad.x, pad.y),
      want = !this.over && (pad.r || b.buf > 0);
    if (m > 0.12) {
      b.hx = pad.x / m;
      b.hz = pad.y / m;
    }
    const go = Math.max(0, Math.min(1, (m - T.turnOnly) / 0.42)) * (want ? T.shootSlow : 1) * T.run; // a small push only turns
    const ex = b.hx * go - b.vx,
      ez = b.hz * go - b.vz,
      e = Math.hypot(ex, ez),
      r = (T.run / (go ? T.accel : T.stop)) * dt;
    if (e <= r) {
      b.vx += ex;
      b.vz += ez;
    } else {
      b.vx += (ex / e) * r;
      b.vz += (ez / e) * r;
    }
    if (want && b.cd <= 0) this.shoot(b);
    b.x += (b.vx + b.kx) * dt;
    b.z += (b.vz + b.kz) * dt;
    const f = Math.exp(-T.knockFade * dt);
    b.kx *= f;
    b.kz *= f;
  }
  private basic(b: Body) {
    b.gun = 'pistol';
    b.ammo = Infinity;
    b.gunT = 0;
    this.ev.empty(b.i);
  }
  private shoot(b: Body) {
    const g = GUNS[b.gun],
      gun = b.gun;
    b.cd = g.wait;
    b.buf = 0;
    b.shield = Math.min(b.shield, 0); // shooting ends the shield
    const a = Math.atan2(b.hz, b.hx),
      q = a + this.assist(b, a, g);
    for (let k = 0; k < g.shots; k++) this.fire(b, g, gun, q + (k - (g.shots - 1) / 2) * g.fan);
    b.kx -= Math.cos(q) * g.kick;
    b.kz -= Math.sin(q) * g.kick;
    this.ev.shoot(b.i, gun);
    if (--b.ammo <= 0) this.basic(b);
  }
  private fire(b: Body, g: GunSpec, gun: Gun, a: number) {
    const s = this.shots.find(o => !o.on);
    if (!s) return;
    const x = Math.cos(a),
      z = Math.sin(a);
    s.on = true;
    s.by = b.i;
    s.gun = gun;
    s.x = s.px = b.x + x * 0.55;
    s.z = s.pz = b.z + z * 0.55;
    s.vx = x * g.speed;
    s.vz = z * g.speed;
    s.r = g.r;
    s.dmg = g.dmg;
    s.hops = g.hops;
    s.left = T.range;
  }
  /** How far to bend a shot towards the person it was clearly meant for. */
  private assist(b: Body, a: number, g: GunSpec) {
    let most = T.helpBot;
    if (!this.io.bot(b.i)) {
      let sum = 0;
      for (const o of this.p) sum += o.kills;
      most = Math.max(T.helpMin, Math.min(T.helpMax, T.help + (sum / this.p.length - b.kills) * T.helpStep));
    }
    let best = 1e9,
      turn = 0;
    for (const o of this.p) {
      if (o === b || o.out > 0 || o.shield > 0) continue;
      const d = Math.hypot(o.x - b.x, o.z - b.z);
      if (d > T.range) continue;
      const lead = (d / g.speed) * 0.75;
      let w = Math.atan2(o.z + o.vz * lead - b.z, o.x + o.vx * lead - b.x) - a;
      w = Math.atan2(Math.sin(w), Math.cos(w));
      const v = Math.abs(w) + d * 0.03;
      if (Math.abs(w) < T.cone && v < best && this.clear(b.x, b.z, o.x, o.z, 0.1)) {
        best = v;
        turn = w;
      }
    }
    return Math.max(-most, Math.min(most, turn));
  }
  private revive(b: Body) {
    let best = -1e9,
      at = SPAWNS[0]!;
    for (const s of SPAWNS) {
      let v = this.io.random() * 0.8,
        near = 7;
      for (const o of this.p) if (o !== b && o.out <= 0) near = Math.min(near, Math.hypot(o.x - s[0], o.z - s[1]));
      v += near;
      for (const k of this.rocks) if (k.gone <= 0 && Math.hypot(k.x - s[0], k.z - s[1]) < k.r + 1) v -= 8;
      if (v > best) {
        best = v;
        at = s;
      }
    }
    b.x = b.px = at[0];
    b.z = b.pz = at[1];
    const d = Math.hypot(at[0], at[1]);
    b.hx = -at[0] / d;
    b.hz = -at[1] / d;
    b.vx = b.vz = b.kx = b.kz = 0;
    b.out = 0;
    b.hp = T.life;
    b.cd = 0.25;
    b.shield = T.shield;
    this.ev.back(b.i);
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
  private wall(b: { x: number; z: number }, r: number) {
    b.x = Math.max(r - T.hw, Math.min(T.hw - r, b.x));
    b.z = Math.max(r - T.hd, Math.min(T.hd - r, b.z));
  }
  /** Out of the rocks and inside the edge. A drifting rock gives way when somebody has nowhere left to go. */
  private free(b: Body) {
    for (let pass = 0; pass < 4; pass++) {
      this.wall(b, T.radius);
      let hit = false;
      for (const k of this.rocks) {
        if (!this.solid(k)) continue;
        let x = b.x - k.x,
          z = b.z - k.z,
          d = Math.hypot(x, z);
        const R = k.r + T.radius;
        if (d >= R - 1e-6) continue;
        if (d < 1e-4) {
          x = 0;
          z = 1;
          d = 1;
        }
        hit = true;
        if (pass === 3 && !k.fixed) {
          k.x = b.x - (x / d) * R;
          k.z = b.z - (z / d) * R;
          k.vx = -(x / d) * k.speed;
          k.vz = -(z / d) * k.speed;
        } else {
          b.x = k.x + (x / d) * R;
          b.z = k.z + (z / d) * R;
        }
      }
      if (!hit) break;
    }
    this.wall(b, T.radius);
  }

  /* ---- rocks ---- */
  private push(k: Rock) {
    const a = this.io.random() * 6.283;
    k.vx = Math.cos(a) * k.speed;
    k.vz = Math.sin(a) * k.speed;
  }
  /** Finds open ground for a rock. `room` keeps it away from the starting places or from the players. */
  private spot(k: Rock, room: number) {
    for (let q = 0; q < 40; q++) {
      const x = (this.io.random() * 2 - 1) * (T.hw - k.r - 0.6),
        z = (this.io.random() * 2 - 1) * (T.hd - k.r - 0.6);
      if (
        this.t
          ? this.p.some(b => b.out <= 0 && Math.hypot(b.x - x, b.z - z) < room + k.r)
          : SPAWNS.some(s => Math.hypot(s[0] - x, s[1] - z) < room + k.r * 0.5)
      )
        continue;
      if (this.rocks.some(o => o !== k && o.gone <= 0 && Math.hypot(o.x - x, o.z - z) < o.r + k.r + 0.9)) continue;
      k.x = k.px = x;
      k.z = k.pz = z;
      return true;
    }
    return false;
  }
  private drift(dt: number) {
    const K = this.rocks;
    for (const k of K) {
      k.px = k.x;
      k.pz = k.z;
      if (k.fixed) continue;
      if (k.gone > 0) {
        if ((k.gone -= dt) <= 0) {
          if (this.spot(k, 1.3)) {
            k.fall = T.rockFall;
            k.hp = T.rockLife;
            this.push(k);
          } else k.gone = 0.4;
        }
        continue;
      }
      if (k.fall > 0) {
        if ((k.fall -= dt) <= 0) this.ev.land(k.i);
        continue;
      }
      if (this.a.orbit) {
        const a = Math.atan2(k.z / 3, k.x / 5.4) + 0.3,
          x = Math.cos(a) * 5.4 - k.x,
          z = Math.sin(a) * 3 - k.z,
          d = Math.hypot(x, z) || 1;
        k.vx += ((x / d) * k.speed - k.vx) * dt * 3;
        k.vz += ((z / d) * k.speed - k.vz) * dt * 3;
      } else {
        const v = Math.hypot(k.vx, k.vz);
        if (v < 0.05) this.push(k);
        else {
          const f = 1 + (k.speed / v - 1) * dt * 1.5;
          k.vx *= f;
          k.vz *= f;
        }
      }
      k.x += k.vx * dt;
      k.z += k.vz * dt;
      const X = T.hw - k.r,
        Z = T.hd - k.r;
      if (Math.abs(k.x) > X) {
        k.x = Math.sign(k.x) * X;
        k.vx = -Math.sign(k.x) * Math.abs(k.vx);
      }
      if (Math.abs(k.z) > Z) {
        k.z = Math.sign(k.z) * Z;
        k.vz = -Math.sign(k.z) * Math.abs(k.vz);
      }
    }
    for (let i = 0; i < K.length; i++)
      for (let j = i + 1; j < K.length; j++) {
        const a = K[i]!,
          b = K[j]!;
        if (!this.solid(a) || !this.solid(b) || (a.fixed && b.fixed)) continue;
        const x = b.x - a.x,
          z = b.z - a.z,
          d = Math.hypot(x, z) || 1,
          o = a.r + b.r - d;
        if (o <= 0) continue;
        const nx = x / d,
          nz = z / d,
          wa = a.fixed ? 0 : b.fixed ? 1 : 0.5;
        a.x -= nx * o * wa;
        a.z -= nz * o * wa;
        b.x += nx * o * (1 - wa);
        b.z += nz * o * (1 - wa);
        const v = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        if (v < 0) {
          a.vx += nx * v * wa * 2;
          a.vz += nz * v * wa * 2;
          b.vx -= nx * v * (1 - wa) * 2;
          b.vz -= nz * v * (1 - wa) * 2;
        }
      }
  }
  /** Is there a free line between two points? */
  clear(x0: number, z0: number, x1: number, z1: number, room = 0.2) {
    const dx = x1 - x0,
      dz = z1 - z0,
      q = dx * dx + dz * dz || 1;
    for (const k of this.rocks) {
      if (!this.solid(k)) continue;
      const u = Math.max(0, Math.min(1, ((k.x - x0) * dx + (k.z - z0) * dz) / q));
      if ((x0 + dx * u - k.x) ** 2 + (z0 + dz * u - k.z) ** 2 < (k.r + room) ** 2) return false;
    }
    return true;
  }

  /* ---- shots ---- */
  private fly(dt: number) {
    for (const s of this.shots) {
      if (!s.on) continue;
      s.px = s.x;
      s.pz = s.z;
      s.x += s.vx * dt;
      s.z += s.vz * dt;
      if ((s.left -= Math.hypot(s.vx, s.vz) * dt) <= 0) {
        s.on = false;
        this.ev.fizz(s.x, s.z, s.by);
        continue;
      }
      for (const k of this.rocks) {
        if (!this.solid(k)) continue;
        const x = s.x - k.x,
          z = s.z - k.z,
          d = Math.hypot(x, z) || 1,
          R = k.r + s.r * 0.5;
        if (d >= R) continue;
        this.ev.chip(k.i, s.x, s.z);
        if (!k.fixed && !this.over) {
          k.vx += s.vx * s.dmg * T.rockPush;
          k.vz += s.vz * s.dmg * T.rockPush;
          if ((k.hp -= s.dmg) <= 0) {
            k.gone = T.rockBack;
            this.ev.smash(k.i);
          }
        }
        const nx = x / d,
          nz = z / d,
          v = s.vx * nx + s.vz * nz;
        if (s.hops > 0 && v < 0) {
          s.hops--;
          s.vx -= 2 * v * nx;
          s.vz -= 2 * v * nz;
          s.x = k.x + nx * R;
          s.z = k.z + nz * R;
          this.ev.hop(s.x, s.z);
        } else s.on = false;
        break;
      }
      if (!s.on) continue;
      const ox = Math.abs(s.x) > T.hw,
        oz = Math.abs(s.z) > T.hd;
      if (ox || oz) {
        if (s.hops > 0) {
          s.hops--;
          if (ox) {
            s.x = Math.sign(s.x) * T.hw;
            s.vx = -s.vx;
          }
          if (oz) {
            s.z = Math.sign(s.z) * T.hd;
            s.vz = -s.vz;
          }
          this.ev.hop(s.x, s.z);
        } else {
          s.on = false;
          this.ev.fizz(s.x, s.z, s.by);
          continue;
        }
      }
      if (this.over) continue;
      let near = 1e9,
        who: Body | null = null;
      for (const b of this.p) {
        if (b.i === s.by || b.out > 0) continue;
        const d = Math.hypot(b.x - s.x, b.z - s.z);
        if (d < T.radius + s.r && d < near) {
          near = d;
          who = b;
        }
      }
      if (who) {
        s.on = false;
        this.hurt(who, s);
      }
    }
  }
  private hurt(b: Body, s: Shot) {
    if (b.shield > 0) {
      this.ev.block(b.i);
      return;
    }
    const v = Math.hypot(s.vx, s.vz);
    b.kx += (s.vx / v) * T.knock * s.dmg;
    b.kz += (s.vz / v) * T.knock * s.dmg;
    if ((b.hp -= s.dmg) > 0) {
      this.ev.hit(b.i, s.by, s.dmg);
      return;
    }
    const by = this.p[s.by]!;
    b.hp = 0;
    b.out = T.respawn;
    b.gun = 'pistol';
    b.ammo = Infinity;
    by.kills++;
    this.ev.down(b.i, s.by);
    let top = -1,
      lone = false;
    for (const o of this.p) {
      if (top < 0 || o.kills > this.p[top]!.kills) {
        top = o.i;
        lone = true;
      } else if (o.kills === this.p[top]!.kills) lone = false;
    }
    const l = lone ? top : -1;
    if (l !== this.lead) {
      this.lead = l;
      if (l >= 0 && this.p[l]!.kills > 1) this.ev.lead(l);
    }
  }

  /* ---- bonuses ---- */
  private bonuses(dt: number) {
    if (this.t >= this.next) {
      const n = this.p.length,
        first = !this.waves++;
      this.next += this.left < T.late ? T.everyLate : T.every;
      for (let k = (first ? 2 : 1) + (n > 4 ? 1 : 0); k > 0; k--) this.offer(first);
    }
    for (const o of this.items) {
      if (!o.on) continue;
      if (o.fall > 0) {
        o.fall -= dt;
        continue;
      }
      if ((o.left -= dt) <= 0) {
        o.on = false;
        continue;
      }
      let near = T.reach,
        who: Body | null = null;
      for (const b of this.p) {
        if (b.out > 0) continue;
        const d = Math.hypot(b.x - o.x, b.z - o.z);
        if (d < near) {
          near = d;
          who = b;
        }
      }
      if (!who) continue;
      o.on = false;
      if (o.kind === 'heart') who.hp = T.life;
      else {
        who.gun = o.kind;
        who.ammo = GUNS[o.kind].ammo;
        who.gunT = T.gunTime;
        who.cd = Math.min(who.cd, 0.1);
      }
      this.ev.take(who.i, o.kind, o.i);
    }
  }
  /** Lands somewhere at least two people can race for, nearer to those who are behind than to the leader. */
  private offer(first: boolean) {
    const o = this.items.find(q => !q.on);
    if (!o) return;
    if (!this.bag.length) {
      this.bag = BAG.slice();
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = (this.io.random() * (i + 1)) | 0;
        [this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!];
      }
    }
    let mean = 0;
    for (const b of this.p) mean += b.kills / this.p.length;
    let best = -1e9;
    for (let q = 0; q < 26; q++) {
      const x = (this.io.random() * 2 - 1) * (T.hw - 1.2),
        z = (this.io.random() * 2 - 1) * (T.hd - 1.2);
      let a = 1e9,
        b = 1e9,
        v = this.io.random(),
        who: Body | null = null;
      for (const p of this.p) {
        if (p.out > 0) continue;
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < a) {
          b = a;
          a = d;
          who = p;
        } else if (d < b) b = d;
      }
      v -= Math.min(4, b - a) * 0.9;
      if (a < 2.4) v -= 4;
      if (who) v += Math.max(-3, Math.min(3, mean - who.kills)) * 0.7;
      for (const k of this.rocks) if (k.gone <= 0 && Math.hypot(k.x - x, k.z - z) < k.r + (k.fixed ? 0.9 : 1.5)) v -= 9;
      for (const i of this.items) if (i.on && Math.hypot(i.x - x, i.z - z) < 4) v -= 3;
      if (v > best) {
        best = v;
        o.x = x;
        o.z = z;
      }
    }
    o.kind = this.bag.pop()!;
    o.on = true;
    o.fall = T.bonusFall;
    o.left = T.bonusLife;
    this.ev.bonus(o.i, first);
  }
  /** Best first. Equal knockouts tie. */
  order(): number[][] {
    const out: number[][] = [];
    for (const b of this.p.slice().sort((a, c) => c.kills - a.kills)) {
      const g = out[out.length - 1];
      if (g && this.p[g[0]!]!.kills === b.kills) g.push(b.i);
      else out.push([b.i]);
    }
    return out;
  }
}
