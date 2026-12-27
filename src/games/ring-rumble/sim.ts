import type { Body, Drop, Events, Input, SimApi } from './api';
import { T, type Power } from './tune';

/** Rule bookkeeping nobody else needs. press: seconds the button has been down, -1 once it has done its job. */
interface Mind {
  press: number;
  was: boolean;
  buf: number;
  want: number;
  comboT: number;
  rest: number;
  landed: boolean;
  fx: number;
  fy: number;
  fz: number;
  vx: number;
  vz: number;
  out: boolean;
  mul: number;
  brake: number;
}
const BAG: Power[] = ['strong', 'speed', 'heart', 'chair'],
  X = T.hw - T.radius,
  Z = T.hd - T.radius,
  clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const NX = [0, 1, 0, -1],
  NZ = [-1, 0, 1, 0];

export class Sim implements SimApi {
  readonly p: Body[];
  readonly drops: Drop[];
  n = 0;
  t = 0;
  over = false;
  tiring = false;
  private m: Mind[];
  private bag: Power[] = [];
  private next = T.first;
  private waves = 0;
  constructor(
    count: number,
    private io: Input,
    private ev: Events,
  ) {
    const at = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i--) {
      const j = (io.random() * (i + 1)) | 0;
      [at[i], at[j]] = [at[j]!, at[i]!];
    }
    this.p = at.map((k, i) => {
      const a = (k / count) * Math.PI * 2 + (count === 2 ? 0 : Math.PI / count),
        x = Math.cos(a) * 4.6,
        z = Math.sin(a) * 2.9,
        d = Math.hypot(x, z);
      return {
        i,
        st: 'free',
        t: 0,
        dur: 1,
        x,
        y: 0,
        z,
        px: x,
        py: 0,
        pz: z,
        vx: 0,
        vz: 0,
        kx: 0,
        kz: 0,
        hx: -x / d,
        hz: -z / d,
        life: T.life,
        fast: 0,
        hops: 0,
        foe: -1,
        cd: 0,
        swing: 0,
        combo: 0,
        stag: 0,
        safe: 0,
        power: null,
        powerT: 0,
        swings: 0,
        tx: 0,
        tz: 0,
        corner: 0,
        side: 0,
        depth: 0,
        out: 0,
      } as Body;
    });
    this.m = this.p.map(() => ({
      press: 0,
      was: false,
      buf: 0,
      want: 0,
      comboT: 0,
      rest: 0,
      landed: true,
      fx: 0,
      fy: 0,
      fz: 0,
      vx: 0,
      vz: 0,
      out: false,
      mul: 1,
      brake: 0,
    }));
    this.drops = Array.from({ length: 4 }, (_, i) => ({
      i,
      on: false,
      kind: 'heart' as Power,
      x: 0,
      z: 0,
      fall: 0,
      left: 0,
    }));
  }
  get left() {
    return Math.max(0, T.time - this.t);
  }
  get alive() {
    let k = 0;
    for (const b of this.p) if (!b.out) k++;
    return k;
  }

  step(dt: number) {
    const was = Math.ceil(this.left),
      P = this.p;
    this.n++;
    if (!this.over) this.t += dt;
    // Whoever is looked at first wins a dead heat, so the starting place moves on every step.
    for (let k = 0; k < P.length; k++) this.drive(P[(k + this.n) % P.length]!, dt);
    this.apart();
    if (this.over) return;
    for (let k = 0; k < P.length; k++) {
      const b = P[(k + this.n) % P.length]!;
      if (b.fast > 0 && b.st === 'free') this.run(b);
      if (b.swing > 0) this.strike(b);
    }
    this.gifts(dt);
    if (this.t >= T.time) {
      if (!this.tiring) {
        this.tiring = true;
        this.ev.tired();
      }
      for (const b of P) if (!b.out) this.hurt(b, -1, T.tired * dt);
    }
    const now = Math.ceil(this.left);
    if (now !== was) this.ev.second(now);
    if (this.alive <= 1) {
      this.over = true;
      this.ev.end();
    }
  }

  /* ---- one wrestler ---- */
  private drive(b: Body, dt: number) {
    const m = this.m[b.i]!,
      pad = this.io.pad(b.i),
      tap = this.io.tap(b.i) && !this.over,
      r = pad.r && !this.over;
    b.px = b.x;
    b.py = b.y;
    b.pz = b.z;
    if (b.st === 'gone') return;
    b.cd -= dt;
    b.stag -= dt;
    b.safe -= dt;
    b.swing -= dt;
    m.buf -= dt;
    m.want -= dt;
    m.rest -= dt;
    if ((m.comboT -= dt) <= 0) b.combo = 0;
    if (b.power && (b.powerT -= dt) <= 0) this.fade(b);
    if (r && (tap || !m.was)) m.press = 1e-6;
    else if (tap) m.buf = T.buffer;
    else if (!r) {
      if (m.press > 0) m.buf = T.buffer;
      m.press = 0;
    } else if (m.press > 0 && (m.press += dt) >= T.hold) {
      m.press = -1;
      m.want = 0.2;
    }
    m.was = r;
    const done = () => {
      m.press = r ? -1 : 0;
      m.buf = m.want = 0;
    };
    if (b.st === 'free') {
      this.walk(b, m, pad.x, pad.y, dt, 1);
      if (b.stag <= 0 && !this.over) {
        if (this.corner(b, m, pad.x, pad.y)) return;
        if (m.want > 0 && b.cd <= 0) {
          m.want = 0;
          b.st = 'reach';
          b.t = b.dur = T.reach;
          this.ev.reach(b.i);
        } else if (m.buf > 0 && b.cd <= 0) this.smack(b, m);
      }
      this.ropes(b, m, pad.x, pad.y);
    } else if (b.st === 'reach') {
      this.walk(b, m, pad.x, pad.y, dt, 0.8);
      this.inside(b);
      b.t -= dt;
      const o = this.near(b, T.reachDist, T.reachCone, true);
      if (o) {
        this.grab(b, o);
        done();
      } else if (!r || b.t <= 0) {
        b.st = 'free';
        b.cd = T.reachMiss;
      }
    } else if (b.st === 'carry') {
      this.walk(b, m, pad.x, pad.y, dt, T.carryRun);
      this.inside(b);
      m.buf = m.want = 0;
      b.t = this.p[b.foe]!.t;
      if (!r) this.toss(b);
    } else if (b.st === 'held') {
      const c = this.p[b.foe]!;
      b.x = c.x;
      b.z = c.z;
      b.y = 1.75;
      b.hx = c.hx;
      b.hz = c.hz;
      b.t -= dt;
      if (tap) b.t -= T.mashLow + (T.mash - T.mashLow) * (b.life / T.life);
      done();
      if (b.t <= 0) this.escape(b, c);
    } else if (b.st === 'thrown') {
      b.t -= dt;
      const q = clamp(1 - b.t / b.dur, 0, 1),
        end = m.out ? T.floor : 0;
      b.x = m.fx + (b.tx - m.fx) * q;
      b.z = m.fz + (b.tz - m.fz) * q;
      b.y = m.fy + (end - m.fy) * q + Math.sin(Math.PI * q) * 1.4;
      done();
      if (b.t <= 0) this.splash(b, m);
    } else if (b.st === 'down') {
      b.x += b.kx * dt;
      b.z += b.kz * dt;
      const f = Math.exp(-T.knockFade * dt);
      b.kx *= f;
      b.kz *= f;
      b.y = Math.max(0, b.y - dt * 9);
      this.inside(b);
      done();
      if ((b.t -= dt) <= 0) {
        b.st = 'free';
        b.safe = T.safe;
        b.vx = b.vz = 0;
      }
    } else if (b.st === 'rope') {
      b.t -= dt;
      const q = clamp(1 - b.t / b.dur, 0, 1),
        nx = NX[b.side]!,
        nz = NZ[b.side]!;
      b.depth = Math.sin(Math.PI * q) * T.stretchDepth;
      if (nx) b.x = nx * (X + b.depth);
      else b.z = nz * (Z + b.depth);
      if (b.t <= 0) this.fling(b, m, pad.x, pad.y);
    } else if (b.st === 'climb') {
      b.t -= dt;
      const q = clamp(1 - b.t / b.dur, 0, 1);
      b.x = m.fx + (this.cx(b.corner) - m.fx) * q;
      b.z = m.fz + (this.cz(b.corner) - m.fz) * q;
      b.y = T.post * q + Math.sin(Math.PI * q) * 0.5;
      done();
      if (b.t <= 0) {
        b.st = 'perch';
        b.t = b.dur = T.perch;
        b.y = T.post;
        this.aim(b, pad.x, pad.y);
      }
    } else if (b.st === 'perch') {
      this.aim(b, pad.x, pad.y);
      if (!this.over) b.t -= dt;
      done();
      if (!this.over && (tap || b.t <= 0)) {
        m.fx = b.x;
        m.fy = b.y;
        m.fz = b.z;
        b.st = 'leap';
        b.t = b.dur = 0.42 + Math.hypot(b.tx - b.x, b.tz - b.z) * 0.05;
        this.ev.leap(b.i);
      }
    } else if (b.st === 'leap') {
      b.t -= dt;
      const q = clamp(1 - b.t / b.dur, 0, 1);
      b.x = m.fx + (b.tx - m.fx) * q;
      b.z = m.fz + (b.tz - m.fz) * q;
      b.y = m.fy * (1 - q) + Math.sin(Math.PI * q) * 1.9;
      done();
      if (b.t <= 0) this.crash(b, m);
    } else if (b.st === 'outside') {
      b.t -= dt;
      const q = clamp((1 - b.t / b.dur - 0.45) / 0.55, 0, 1),
        e = q * q * (3 - 2 * q);
      b.x = m.fx + (b.tx - m.fx) * e;
      b.z = m.fz + (b.tz - m.fz) * e;
      b.y = T.floor * (1 - e) + Math.sin(Math.PI * e) * 1.7;
      done();
      if (b.t <= 0) {
        b.st = 'free';
        b.y = 0;
        b.safe = T.safe + 0.3;
        b.vx = b.vz = b.kx = b.kz = 0;
        const d = Math.hypot(b.x, b.z) || 1;
        b.hx = -b.x / d;
        b.hz = -b.z / d;
        this.ev.back(b.i);
      }
    }
  }
  private cx(k: number) {
    return k & 1 ? T.hw : -T.hw;
  }
  private cz(k: number) {
    return k & 2 ? T.hd : -T.hd;
  }
  private walk(b: Body, m: Mind, x: number, z: number, dt: number, k: number) {
    let l = this.over ? 0 : Math.hypot(x, z);
    if (l < 0.12) l = 0;
    else {
      x /= l;
      z /= l;
      l = Math.min(1, l / 0.75);
    }
    const boost = b.power === 'speed' ? T.speed : 1;
    if (b.stag > 0) l *= 0.3;
    if (b.fast > 0 && b.st === 'free' && !this.over) {
      b.fast -= dt;
      m.brake -= dt;
      let a = Math.atan2(b.vz, b.vx);
      if (l) {
        const dot = x * Math.cos(a) + z * Math.sin(a);
        if (dot < -0.35) {
          if (m.brake <= 0) b.fast -= dt * 4;
        } else {
          const w = Math.atan2(z, x) - a,
            q = Math.atan2(Math.sin(w), Math.cos(w));
          a += clamp(q, -2.6 * dt, 2.6 * dt);
        }
      }
      const v = T.run + ((b.hops > 1 ? T.fling2 : T.fling) - T.run) * clamp(b.fast / 0.3, 0, 1);
      b.vx = Math.cos(a) * v;
      b.vz = Math.sin(a) * v;
      b.hx = Math.cos(a);
      b.hz = Math.sin(a);
      if (b.fast <= 0) {
        b.fast = 0;
        b.hops = 0;
      }
    } else {
      if (b.fast) b.fast = b.hops = 0;
      if (l && b.stag <= 0 && b.swing <= 0) {
        b.hx = x;
        b.hz = z;
      }
      const top = T.run * k * l * boost,
        ex = x * top - b.vx,
        ez = z * top - b.vz,
        e = Math.hypot(ex, ez),
        r = (T.run / (l ? T.accel : T.stop)) * dt;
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
    b.y = Math.max(0, b.y - dt * 9);
  }
  private inside(b: Body) {
    if (Math.abs(b.x) > X) {
      b.x = Math.sign(b.x) * X;
      b.kx *= -0.6;
    }
    if (Math.abs(b.z) > Z) {
      b.z = Math.sign(b.z) * Z;
      b.kz *= -0.6;
    }
  }

  /* ---- ropes and corners ---- */
  private ropes(b: Body, m: Mind, x: number, z: number) {
    if (Math.abs(b.x) <= X && Math.abs(b.z) <= Z) return;
    const side = Math.abs(b.x) > X ? (b.x > 0 ? 1 : 3) : b.z > 0 ? 2 : 0,
      nx = NX[side]!,
      nz = NZ[side]!,
      v = b.vx * nx + b.vz * nz;
    if (this.over || b.stag > 0 || v < 2.2 || (b.fast <= 0 && x * nx + z * nz < 0.3)) {
      this.inside(b);
      return;
    }
    m.vx = b.vx;
    m.vz = b.vz;
    this.inside(b);
    b.kx = b.kz = 0;
    b.st = 'rope';
    b.side = side;
    b.depth = 0;
    b.t = b.dur = T.stretch;
    b.hops = b.fast > 0 ? b.hops + 1 : 1;
    b.swing = 0;
    this.ev.rope(b.i, side, b.hops);
  }
  private fling(b: Body, m: Mind, x: number, z: number) {
    const nx = NX[b.side]!,
      nz = NZ[b.side]!,
      l = Math.hypot(x, z);
    let dx = m.vx - 2 * nx * (m.vx * nx + m.vz * nz),
      dz = m.vz - 2 * nz * (m.vx * nx + m.vz * nz);
    if (l > 0.3 && (x * nx + z * nz) / l < -0.1) {
      dx = x / l;
      dz = z / l;
    }
    let d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    const inn = -(dx * nx + dz * nz);
    if (inn < 0.4) {
      dx -= nx * (0.4 - inn);
      dz -= nz * (0.4 - inn);
      d = Math.hypot(dx, dz);
      dx /= d;
      dz /= d;
    }
    b.st = 'free';
    b.depth = 0;
    this.inside(b);
    const v = b.hops > 1 ? T.fling2 : T.fling;
    b.vx = dx * v;
    b.vz = dz * v;
    b.hx = dx;
    b.hz = dz;
    b.fast = T.fastTime;
    m.brake = 0.35;
    this.ev.fling(b.i, b.side, b.hops);
  }
  private corner(b: Body, m: Mind, x: number, z: number) {
    const l = Math.hypot(x, z);
    if (l < 0.5 || m.rest > 0) return false;
    const k = (b.x > 0 ? 1 : 0) | (b.z > 0 ? 2 : 0),
      dx = this.cx(k) - b.x,
      dz = this.cz(k) - b.z,
      d = Math.hypot(dx, dz);
    if (d > T.corner || (dx * x + dz * z) / (d * l) < 0.6) return false;
    for (const o of this.p) if (o !== b && o.corner === k && (o.st === 'climb' || o.st === 'perch')) return false;
    b.st = 'climb';
    b.corner = k;
    b.t = b.dur = T.climb;
    m.fx = b.x;
    m.fz = b.z;
    b.fast = b.hops = 0;
    b.vx = b.vz = b.kx = b.kz = 0;
    b.swing = 0;
    m.rest = T.cornerRest;
    this.ev.climb(b.i, k);
    return true;
  }
  /** Where the dive will land: the stick picks the spot, or the nearest person when the thumb is off. It leans towards people. */
  private aim(b: Body, x: number, z: number) {
    const l = Math.hypot(x, z);
    let tx = b.x + x * T.leapMax,
      tz = b.z + z * T.leapMax,
      near = l > 0.2 ? 1.4 : 1e9,
      who: Body | null = null;
    if (l <= 0.2) {
      tx = b.x * 0.35;
      tz = b.z * 0.35;
    }
    for (const o of this.p) {
      if (o === b || !this.ground(o)) continue;
      const d = l > 0.2 ? Math.hypot(o.x - tx, o.z - tz) : Math.hypot(o.x - b.x, o.z - b.z);
      if (d < near) {
        near = d;
        who = o;
      }
    }
    if (who) {
      const k = l > 0.2 ? 0.6 : 1;
      tx += (who.x - tx) * k;
      tz += (who.z - tz) * k;
      const d = Math.hypot(tx - b.x, tz - b.z);
      if (d > T.leapMax) {
        tx = b.x + ((tx - b.x) / d) * T.leapMax;
        tz = b.z + ((tz - b.z) / d) * T.leapMax;
      }
    }
    b.tx = clamp(tx, -X, X);
    b.tz = clamp(tz, -Z, Z);
    const d = Math.hypot(b.tx - b.x, b.tz - b.z) || 1;
    b.hx = (b.tx - b.x) / d;
    b.hz = (b.tz - b.z) / d;
  }
  private crash(b: Body, m: Mind) {
    b.y = 0;
    b.vx = b.vz = b.kx = b.kz = 0;
    let hits = 0;
    const mul = b.power === 'strong' ? T.strong : 1;
    if (this.over) {
      b.st = 'free';
      this.ev.land(b.i, 1);
      return;
    }
    for (const o of this.p) {
      if (o === b || o.safe > 0 || !this.ground(o)) continue;
      const x = o.x - b.x,
        z = o.z - b.z,
        d = Math.hypot(x, z);
      if (d < T.leapHit) hits++;
    }
    this.ev.land(b.i, hits);
    b.st = 'free';
    b.cd = b.safe = 0.3;
    if (!hits) {
      this.floor(b, 0, 0, 0, T.leapMiss);
      if (b.life > T.leapMissDmg) this.hurt(b, -1, T.leapMissDmg);
      return;
    }
    for (const o of this.p) {
      if (o === b || o.safe > 0 || !this.ground(o)) continue;
      const x = o.x - b.x,
        z = o.z - b.z,
        d = Math.hypot(x, z);
      if (d >= T.leapHit) continue;
      this.floor(o, x / (d || 1), z / (d || 1), 4, T.leapDown);
      const dmg = T.leapDmg * mul * (1 - (0.4 * d) / T.leapHit);
      this.ev.hit(o.i, b.i, dmg, true);
      this.hurt(o, b.i, dmg);
    }
    void m;
  }

  /* ---- smacks, runs and falls ---- */
  /** On the mat and within reach of others. */
  private ground(o: Body) {
    return o.st === 'free' || o.st === 'reach' || o.st === 'carry' || o.st === 'down' || o.st === 'rope';
  }
  private near(b: Body, reach: number, cone: number, grab: boolean) {
    let best = 1e9,
      who: Body | null = null;
    for (const o of this.p) {
      if (
        o === b ||
        o.safe > 0 ||
        !(grab
          ? o.st === 'free' || o.st === 'reach' || o.st === 'down' || o.st === 'rope'
          : o.st === 'perch' || (this.ground(o) && o.st !== 'down'))
      )
        continue;
      const x = o.x - b.x,
        z = o.z - b.z,
        d = Math.hypot(x, z);
      if (d > reach + (o.st === 'perch' ? 0.3 : 0) || d > best) continue;
      if (d > 0.6 && (x * b.hx + z * b.hz) / d < Math.cos(cone)) continue;
      best = d;
      who = o;
    }
    return who;
  }
  private smack(b: Body, m: Mind) {
    const chair = b.power === 'chair',
      o = this.near(b, (chair ? T.chairReach : T.smackReach) + 0.5, T.smackCone * 1.15, false);
    m.buf = 0;
    if (o) {
      const x = o.x - b.x,
        z = o.z - b.z,
        d = Math.hypot(x, z) || 1;
      b.hx = x / d;
      b.hz = z / d;
    }
    b.cd = chair ? T.smackCd * 1.4 : T.smackCd;
    b.swing = T.swing;
    m.landed = false;
    if (b.fast <= 0) {
      b.kx += b.hx * 2.4;
      b.kz += b.hz * 2.4;
    }
    this.ev.smack(b.i, chair);
  }
  private strike(b: Body) {
    const m = this.m[b.i]!;
    if (m.landed || (b.st !== 'free' && b.st !== 'reach')) return;
    const chair = b.power === 'chair';
    if (!chair) {
      const o = this.near(b, T.smackReach, T.smackCone, false);
      if (o) {
        m.landed = true;
        this.blow(b, o, T.smackDmg[b.combo]!, b.combo === 2);
        b.combo = (b.combo + 1) % 3;
        m.comboT = T.comboGap;
      }
      return;
    }
    let any = false;
    for (const o of this.p) {
      if (o === b || o.safe > 0 || o.st === 'down' || !(this.ground(o) || o.st === 'perch')) continue;
      const x = o.x - b.x,
        z = o.z - b.z,
        d = Math.hypot(x, z);
      if (d > T.chairReach || (d > 0.6 && (x * b.hx + z * b.hz) / d < Math.cos(T.smackCone))) continue;
      any = true;
      this.blow(b, o, T.chairDmg, true);
    }
    if (any) {
      m.landed = true;
      if (--b.swings <= 0) this.fade(b);
    }
  }
  private blow(b: Body, o: Body, dmg: number, big: boolean) {
    const x = o.x - b.x,
      z = o.z - b.z,
      d = Math.hypot(x, z) || 1,
      was = o.st;
    if (b.power === 'strong') dmg *= T.strong;
    if (o.fast > 0) {
      big = true;
      dmg += 4;
    }
    if (was === 'perch') {
      this.floor(o, -Math.sign(o.x), -Math.sign(o.z), 5, T.downTime);
      this.ev.fall(o.i, b.i);
    } else if (big) this.floor(o, x / d, z / d, T.smackKnock * 1.5, T.downTime);
    else {
      this.loose(o);
      o.st = 'free';
      o.depth = 0;
      o.stag = T.stagger;
      o.kx += (x / d) * T.smackKnock;
      o.kz += (z / d) * T.smackKnock;
    }
    this.ev.hit(o.i, b.i, dmg, big || was === 'perch');
    this.hurt(o, b.i, dmg);
  }
  /** Rope speed runs people over. */
  private run(b: Body) {
    const v = Math.hypot(b.vx, b.vz);
    if (v < T.run) return;
    const hops = b.hops,
      mul = b.power === 'strong' ? T.strong : 1,
      dx = b.vx / v,
      dz = b.vz / v;
    let any = false;
    for (const o of this.p) {
      if (o === b || o.safe > 0 || o.st === 'down' || !this.ground(o)) continue;
      const x = o.x - b.x,
        z = o.z - b.z,
        d = Math.hypot(x, z);
      if (d > T.radius * 2 + 0.25 || x * dx + z * dz <= 0) continue;
      const dmg = (hops > 1 ? T.tackle2 : T.tackle) * mul;
      if (o.fast > 0 && o.vx * dx + o.vz * dz < 0) {
        this.floor(o, dx, dz, 5, T.tackleDown);
        this.floor(b, -dx, -dz, 5, T.tackleDown);
        this.ev.tackle(o.i, b.i, hops);
        this.ev.tackle(b.i, o.i, hops);
        this.hurt(o, b.i, dmg * 0.6);
        this.hurt(b, o.i, dmg * 0.6);
        return;
      }
      any = true;
      this.floor(o, dx, dz, T.tackleKnock, T.tackleDown);
      this.ev.tackle(o.i, b.i, hops);
      this.hurt(o, b.i, dmg);
    }
    if (any) {
      b.fast = b.hops = 0;
      b.vx *= 0.3;
      b.vz *= 0.3;
      b.cd = Math.max(b.cd, 0.2);
    }
  }
  /** Flat on the mat, pushed along (x, z). */
  private floor(o: Body, x: number, z: number, v: number, t: number) {
    this.loose(o);
    if (o.st === 'perch') {
      o.x = clamp(o.x, -X, X);
      o.z = clamp(o.z, -Z, Z);
    }
    o.st = 'down';
    o.t = o.dur = t;
    o.fast = o.hops = 0;
    o.depth = 0;
    o.swing = 0;
    o.combo = 0;
    o.vx = o.vz = 0;
    o.kx = x * v;
    o.kz = z * v;
  }

  /* ---- grabbing and throwing ---- */
  private grab(b: Body, o: Body) {
    b.st = 'carry';
    b.t = b.dur = T.holdMax;
    b.foe = o.i;
    b.swing = 0;
    o.st = 'held';
    o.foe = b.i;
    o.t = o.dur = T.holdMax;
    o.fast = o.hops = o.depth = 0;
    o.swing = 0;
    o.stag = 0;
    o.vx = o.vz = o.kx = o.kz = 0;
    this.ev.grab(b.i, o.i);
  }
  /** Whoever `c` was holding lands on their feet. */
  private loose(c: Body) {
    if (c.st !== 'carry') return;
    const o = this.p[c.foe]!;
    c.foe = -1;
    c.st = 'free';
    o.foe = -1;
    o.st = 'free';
    o.safe = 0.35;
    o.x = clamp(c.x - c.hx * 0.6, -X, X);
    o.z = clamp(c.z - c.hz * 0.6, -Z, Z);
  }
  private escape(o: Body, c: Body) {
    this.loose(c);
    c.stag = 0.5;
    c.cd = 0.4;
    c.kx = c.hx * 3;
    c.kz = c.hz * 3;
    o.kx = -c.hx * 4;
    o.kz = -c.hz * 4;
    this.ev.escape(o.i, c.i);
  }
  private toss(b: Body) {
    const o = this.p[b.foe]!,
      m = this.m[o.i]!,
      d = T.throwDist + (b.power === 'strong' ? 1.2 : 0),
      g = 1.4;
    let tx = b.x + b.hx * d,
      tz = b.z + b.hz * d;
    const ox = Math.abs(tx) > T.hw - 0.3,
      oz = Math.abs(tz) > T.hd - 0.3;
    m.out = ox || oz;
    if (ox) tx = Math.sign(tx) * (T.hw + g);
    if (oz) tz = Math.sign(tz) * (T.hd + g);
    m.fx = o.x;
    m.fy = 1.75;
    m.fz = o.z;
    m.mul = b.power === 'strong' ? T.strong : 1;
    o.tx = tx;
    o.tz = tz;
    o.st = 'thrown';
    o.t = o.dur = T.throwTime;
    o.hx = b.hx;
    o.hz = b.hz;
    b.st = 'free';
    b.foe = -1;
    b.cd = 0.25;
    this.ev.toss(b.i, o.i, m.out);
  }
  private splash(b: Body, m: Mind) {
    const by = b.foe;
    b.foe = -1;
    b.kx = b.kz = b.vx = b.vz = 0;
    if (m.out) {
      b.y = T.floor;
      if (this.over) {
        b.st = 'outside';
        b.t = b.dur = T.outTime;
      } else if (b.life <= T.low) {
        this.leave(b, by, 'over');
        return;
      }
      b.st = 'outside';
      b.t = b.dur = T.outTime;
      m.fx = b.x;
      m.fz = b.z;
      b.tx = clamp(b.x, 0.5 - X, X - 0.5);
      b.tz = clamp(b.z, 0.5 - Z, Z - 0.5);
      this.ev.splat(b.i, by);
      this.hurt(b, by, T.outHurt);
      return;
    }
    b.y = 0;
    this.floor(b, b.hx, b.hz, 2, T.downTime);
    this.ev.slam(b.i, by);
    if (!this.over)
      for (const o of this.p) {
        if (o === b || o.i === by || o.safe > 0 || !this.ground(o) || o.st === 'down') continue;
        const x = o.x - b.x,
          z = o.z - b.z,
          d = Math.hypot(x, z) || 1;
        if (d > 1.15) continue;
        this.floor(o, x / d, z / d, 4, T.downTime);
        this.ev.hit(o.i, by, T.throwHit * m.mul, true);
        this.hurt(o, by, T.throwHit * m.mul);
      }
    this.hurt(b, by, T.throwDmg * m.mul);
  }
  private hurt(b: Body, by: number, dmg: number) {
    if (this.over || b.out) return;
    const was = b.life;
    b.life = Math.max(0, was - dmg);
    if (b.life <= 0) this.leave(b, by, 'life');
    else if (was > T.low && b.life <= T.low) this.ev.low(b.i);
  }
  private leave(b: Body, by: number, how: 'life' | 'over') {
    this.loose(b);
    if (b.st === 'held') {
      const c = this.p[b.foe]!;
      c.st = 'free';
      c.foe = -1;
    }
    b.st = 'gone';
    b.foe = -1;
    b.t = b.dur = 1;
    b.life = 0;
    b.power = null;
    b.fast = b.hops = b.depth = b.swing = 0;
    b.out = this.n;
    this.ev.gone(b.i, by, how, this.alive);
  }
  private apart() {
    const P = this.p,
      R = T.radius * 2,
      up = (o: Body) => o.st === 'free' || o.st === 'reach' || o.st === 'carry';
    for (let i = 0; i < P.length; i++)
      for (let j = i + 1; j < P.length; j++) {
        const a = P[i]!,
          b = P[j]!;
        if (!up(a) || !up(b)) continue;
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
        a.x = clamp(a.x - x * k, -X, X);
        a.z = clamp(a.z - z * k, -Z, Z);
        b.x = clamp(b.x + x * k, -X, X);
        b.z = clamp(b.z + z * k, -Z, Z);
      }
  }

  /* ---- power-ups ---- */
  private fade(b: Body) {
    b.power = null;
    b.powerT = 0;
    b.swings = 0;
    this.ev.fade(b.i);
  }
  private gifts(dt: number) {
    if (this.t >= this.next && !this.tiring) {
      const first = !this.waves++;
      this.next += T.every;
      for (let k = this.alive > 4 ? 2 : 1; k > 0; k--) this.offer(first);
    }
    for (const o of this.drops) {
      if (!o.on) continue;
      if (o.fall > 0) {
        o.fall -= dt;
        continue;
      }
      if ((o.left -= dt) <= 0) {
        o.on = false;
        continue;
      }
      let near = T.dropReach,
        who: Body | null = null;
      for (const b of this.p) {
        if (b.st !== 'free' && b.st !== 'reach' && b.st !== 'carry') continue;
        const d = Math.hypot(b.x - o.x, b.z - o.z);
        if (d < near) {
          near = d;
          who = b;
        }
      }
      if (!who) continue;
      o.on = false;
      if (o.kind === 'heart') who.life = Math.min(T.life, who.life + T.heart);
      else {
        who.power = o.kind;
        who.powerT = o.kind === 'chair' ? T.powerTime * 1.7 : T.powerTime;
        who.swings = o.kind === 'chair' ? T.chairs : 0;
      }
      this.ev.take(who.i, o.kind);
    }
  }
  /** Lands where at least two people can race for it, nearer to those with less life. */
  private offer(first: boolean) {
    const o = this.drops.find(q => !q.on);
    if (!o) return;
    if (!this.bag.length) {
      this.bag = BAG.slice();
      for (let i = this.bag.length - 1; i > 0; i--) {
        const j = (this.io.random() * (i + 1)) | 0;
        [this.bag[i], this.bag[j]] = [this.bag[j]!, this.bag[i]!];
      }
    }
    let mean = 0,
      k = 0;
    for (const b of this.p)
      if (!b.out) {
        mean += b.life;
        k++;
      }
    mean /= k || 1;
    let best = -1e9;
    for (let q = 0; q < 24; q++) {
      const x = (this.io.random() * 2 - 1) * (T.hw - 1.6),
        z = (this.io.random() * 2 - 1) * (T.hd - 1.4);
      let a = 1e9,
        c = 1e9,
        v = this.io.random(),
        who: Body | null = null;
      for (const b of this.p) {
        if (b.out) continue;
        const d = Math.hypot(b.x - x, b.z - z);
        if (d < a) {
          c = a;
          a = d;
          who = b;
        } else if (d < c) c = d;
      }
      v -= Math.min(4, c - a) * 0.8;
      if (a < 2) v -= 3;
      if (who) v += clamp((mean - who.life) / 25, -1.5, 1.5);
      for (const i of this.drops) if (i.on && i !== o && Math.hypot(i.x - x, i.z - z) < 3) v -= 3;
      if (v > best) {
        best = v;
        o.x = x;
        o.z = z;
      }
    }
    o.kind = this.bag.pop()!;
    o.on = true;
    o.fall = T.dropFall;
    o.left = T.dropLife;
    this.ev.drop(o.i, first);
  }
  /** Best first: whoever is still in, then the last to leave. Leaving in the same step ties. */
  order(): number[][] {
    const key = (b: Body) => b.out || Infinity,
      out: number[][] = [];
    for (const b of this.p.slice().sort((a, c) => (key(a) === key(c) ? 0 : key(c) > key(a) ? 1 : -1))) {
      const g = out[out.length - 1];
      if (g && key(this.p[g[0]!]!) === key(b)) g.push(b.i);
      else out.push([b.i]);
    }
    return out;
  }
}
