import type { BotMove } from '../../shared/types';
import type { Body, SimApi } from './api';
import { T } from './tune';

/** aim: error in metres and radians. react: how old the picture in their head is. greed: how far they go for a drop. dodge: chance to notice a dive or a runner. mash: taps a second when held. rest: seconds between attacks. The last four say how much they like each kind of attack. */
interface Style {
  aim: number;
  react: number;
  greed: number;
  dodge: number;
  mash: number;
  rest: number;
  brawl: number;
  grab: number;
  rope: number;
  corner: number;
  middle: number;
}
export const STYLES: Style[] = [
  {
    aim: 0.45,
    react: 0.2,
    greed: 4,
    dodge: 0.3,
    mash: 4.2,
    rest: 1.1,
    brawl: 4.4,
    grab: 1.3,
    rope: 1.2,
    corner: 0.7,
    middle: 0,
  }, // brawler
  {
    aim: 0.42,
    react: 0.22,
    greed: 5,
    dodge: 0.45,
    mash: 5,
    rest: 1.05,
    brawl: 2.8,
    grab: 2.4,
    rope: 1.1,
    corner: 0.8,
    middle: 0,
  }, // thrower
  {
    aim: 0.6,
    react: 0.24,
    greed: 5,
    dodge: 0.3,
    mash: 4,
    rest: 1.4,
    brawl: 2.6,
    grab: 0.7,
    rope: 2.8,
    corner: 0.8,
    middle: 0,
  }, // rope runner
  {
    aim: 0.62,
    react: 0.22,
    greed: 4,
    dodge: 0.32,
    mash: 4,
    rest: 1.4,
    brawl: 2.6,
    grab: 0.7,
    rope: 1,
    corner: 2.6,
    middle: 0,
  }, // high flyer
  {
    aim: 0.48,
    react: 0.24,
    greed: 9,
    dodge: 0.35,
    mash: 4.2,
    rest: 1.35,
    brawl: 3.2,
    grab: 1,
    rope: 1.2,
    corner: 1,
    middle: 0,
  }, // collector
  {
    aim: 0.4,
    react: 0.22,
    greed: 6,
    dodge: 0.6,
    mash: 5,
    rest: 1.25,
    brawl: 3.2,
    grab: 1.4,
    rope: 1.4,
    corner: 0.8,
    middle: 1,
  }, // waits in the middle
  {
    aim: 0.45,
    react: 0.24,
    greed: 6,
    dodge: 0.4,
    mash: 4.2,
    rest: 1.25,
    brawl: 3,
    grab: 1.1,
    rope: 1.5,
    corner: 1.2,
    middle: 0,
  }, // all-rounder
  {
    aim: 0.65,
    react: 0.17,
    greed: 6,
    dodge: 0.3,
    mash: 5.2,
    rest: 1,
    brawl: 3.4,
    grab: 1.2,
    rope: 1.8,
    corner: 1.4,
    middle: 0,
  }, // wild one
];
type Mode = 'rest' | 'brawl' | 'grab' | 'rope' | 'corner' | 'drop';
interface Mind {
  st: Style;
  mode: Mode;
  left: number;
  think: number;
  foe: number;
  drop: number;
  side: number;
  burst: number;
  tapT: number;
  hold: number;
  err: number;
  errT: number;
  wait: number;
  ax: number;
  az: number;
  dodge: number;
  dx: number;
  dz: number;
  alert: number;
  sx: number;
  sz: number;
  jog: number;
  jx: number;
  jz: number;
  wall: number;
  corner: number;
  slam: boolean;
  was: string;
}
const away = (b: Body) => b.st === 'gone' || b.st === 'outside' || b.st === 'thrown';

export class Bots {
  private m: Mind[];
  private out: BotMove & { x: number; y: number; r: boolean; tap: boolean } = { x: 0, y: 0, r: false, tap: false };
  private w = [0, 0, 0, 0];
  constructor(
    private s: SimApi,
    seats: number[],
    private rnd: () => number,
  ) {
    this.m = seats.map(seat => ({
      st: STYLES[seat % 8]!,
      mode: 'rest',
      left: 0.3 + rnd() * 0.7,
      think: rnd() * 0.3,
      foe: -1,
      drop: -1,
      side: rnd() < 0.5 ? -1 : 1,
      burst: 0,
      tapT: 0,
      hold: 0,
      err: 0,
      errT: 0,
      wait: 0,
      ax: 0,
      az: 0,
      dodge: 0,
      dx: 0,
      dz: 0,
      alert: 0,
      sx: 99,
      sz: 99,
      jog: 0,
      jx: 0,
      jz: 0,
      wall: 0,
      corner: 0,
      slam: false,
      was: 'free',
    }));
  }
  move(i: number): BotMove {
    const s = this.s,
      b = s.p[i]!,
      m = this.m[i]!,
      o = this.out,
      dt = 1 / 60,
      fresh = b.st !== m.was;
    m.was = b.st;
    o.x = o.y = 0;
    o.r = o.tap = false;
    if (s.over) return o;
    if ((m.errT -= dt) <= 0) {
      m.errT = 0.3 + this.rnd() * 0.3;
      m.err = (this.rnd() + this.rnd() - 1) * m.st.aim;
    }
    m.alert -= dt;
    m.tapT -= dt;
    const e = m.foe >= 0 ? s.p[m.foe]! : null;
    switch (b.st) {
      case 'held':
        if (fresh) m.wait = 0.2 + this.rnd() * 0.25;
        if ((m.wait -= dt) <= 0) {
          o.tap = true;
          m.wait = (0.7 + this.rnd() * 0.6) / m.st.mash;
        }
        return o;
      case 'reach':
        m.hold = 0;
        o.r = true;
        if (e && !away(e)) this.go(b, e.x, e.z, 0.9);
        return o;
      case 'carry':
        if (fresh) {
          m.slam = this.rnd() < 0.4;
          m.wait = 0;
          m.ax = 0.5 + this.rnd() * 0.9;
        }
        m.wait += dt;
        return this.haul(b, m);
      case 'perch':
        return this.dive(b, m, fresh);
      case 'rope':
        if (e && m.mode === 'rope') this.go(b, e.x + m.err, e.z + m.err, 1);
        return o; // lines up the fling
      case 'free':
        break;
      default:
        m.hold = 0;
        if (m.mode !== 'rest') this.rest(m, 0.3);
        return o;
    }
    if (m.hold > 0) {
      m.hold -= dt;
      o.r = true;
      if (e) this.go(b, e.x, e.z, 1);
      return o;
    }
    if (b.stag > 0) return o;
    if ((m.think -= dt) <= 0) {
      m.think = 0.2 + this.rnd() * 0.2;
      this.plan(b, m);
    }
    if (m.jog > 0) {
      m.jog -= dt;
      o.x = m.jx;
      o.y = m.jz;
      this.inside(b, 1.2);
      return o;
    }
    if (m.dodge > 0) {
      m.dodge -= dt;
      o.x = m.dx;
      o.y = m.dz;
      this.inside(b, 0.9);
      return o;
    }
    if ((m.left -= dt) <= 0) this.choose(b, m);
    if (b.fast > 0) {
      if (e && !away(e)) this.go(b, e.x + m.err, e.z + m.err, 1);
      return o;
    }
    if (!e || away(e)) {
      m.think = Math.min(m.think, 0.05);
      this.go(b, Math.sin(s.t * 0.7 + i * 2) * 3, Math.cos(s.t * 0.9 + i) * 1.8, 0.6);
      return o;
    }
    const x = e.x - e.vx * m.st.react * 0.6,
      z = e.z - e.vz * m.st.react * 0.6,
      d = Math.hypot(x - b.x, z - b.z) || 1,
      ux = (x - b.x) / d,
      uz = (z - b.z) / d;
    if (m.mode === 'drop') {
      const q = s.drops[m.drop];
      if (!q?.on) this.choose(b, m);
      else {
        this.go(b, q.x, q.z, Math.hypot(q.x - b.x, q.z - b.z) < 0.3 ? 0.3 : 1);
        this.slap(b, m, d);
        this.inside(b, 0.7);
        this.stuck(b, m);
        return o;
      }
    }
    if (m.mode === 'corner') {
      const cx = m.corner & 1 ? T.hw : -T.hw,
        cz = m.corner & 2 ? T.hd : -T.hd;
      this.go(b, cx, cz, 1);
      this.stuck(b, m);
      return o;
    }
    if (m.mode === 'rope') {
      this.go(
        b,
        m.wall === 1 ? T.hw + 2 : m.wall === 3 ? -T.hw - 2 : b.x,
        m.wall === 2 ? T.hd + 2 : m.wall === 0 ? -T.hd - 2 : b.z,
        1,
      );
      this.stuck(b, m);
      return o;
    }
    if (m.mode === 'rest') {
      const near = d < 2.6 ? -0.8 : d > 4 ? 0.7 : 0;
      o.x = ux * near - uz * m.side * 0.55;
      o.y = uz * near + ux * m.side * 0.55;
      if (m.st.middle || b.life <= T.low) {
        o.x -= b.x * 0.16;
        o.y -= b.z * 0.22;
      }
      if (d < T.smackReach * 0.85) this.slap(b, m, d);
      this.inside(b, 1.1);
      this.stuck(b, m);
      return o;
    }
    const c = Math.cos(m.err * 0.8),
      n = Math.sin(m.err * 0.8),
      go = d > (m.mode === 'grab' ? 1.1 : 1.25) ? 1 : 0.35;
    o.x = (ux * c - uz * n) * go;
    o.y = (uz * c + ux * n) * go;
    if (m.mode === 'grab') {
      if (d < 1.95 && e.safe <= 0.25 && b.cd <= 0 && m.tapT <= 0) {
        o.tap = o.r = true;
        m.hold = T.hold + 0.12;
        m.tapT = 0.9 + this.rnd() * 0.8;
        m.left = Math.min(m.left, 0.9);
      }
    } else if (e.st === 'down') {
      const k = d < 1.7 ? -0.5 : 0;
      o.x = ux * k - uz * m.side * 0.5;
      o.y = uz * k + ux * m.side * 0.5;
    } else this.slap(b, m, d);
    this.inside(b, 0.75);
    this.stuck(b, m);
    return o;
  }

  /* ---- one move at a time ---- */
  private slap(b: Body, m: Mind, d: number) {
    if (
      m.tapT > 0 ||
      b.cd > 0 ||
      d > (b.power === 'chair' ? T.chairReach : T.smackReach) + 0.05 + Math.abs(m.err) * 0.5
    )
      return;
    this.out.tap = true;
    m.tapT = T.smackCd + 0.04 + this.rnd() * 0.16;
    if (--m.burst <= 0) {
      m.burst = 2 + ((this.rnd() * 3) | 0);
      if (m.mode === 'brawl') this.rest(m, m.st.rest * (0.6 + this.rnd() * 0.8));
      else m.tapT += 0.4;
    }
  }
  /** Carrying: to the nearest rope and over it, or a slam onto somebody standing about. */
  private haul(b: Body, m: Mind) {
    const o = this.out,
      who = b.foe >= 0 ? this.s.p[b.foe]! : null,
      low = !!who && who.life <= T.low,
      left = who ? who.t : 0,
      ready = m.wait > m.ax;
    o.r = true; // `left` is how long the other one can still be held
    if (m.slam && !low) {
      let best = 5,
        at: Body | null = null;
      for (const q of this.s.p) {
        if (q === b || q === who || q.st !== 'free') continue;
        const d = Math.hypot(q.x - b.x, q.z - b.z);
        if (d < best) {
          best = d;
          at = q;
        }
      }
      if (at) {
        this.go(b, at.x + m.err, at.z + m.err, 1);
        if (ready && (Math.abs(best - T.throwDist) < 0.8 || left < 0.55)) o.r = false;
        return o;
      }
      o.x = b.x > 0 ? -1 : 1;
      o.y = m.err * 0.4;
      if (ready) o.r = false;
      return o;
    } // nobody to hit: a plain slam across the ring
    const l = T.hw + b.x,
      r = T.hw - b.x,
      u = T.hd + b.z,
      f = T.hd - b.z,
      d = Math.min(l, r, u, f),
      x = d === l ? -1 : d === r ? 1 : 0,
      z = x ? 0 : d === u ? -1 : 1;
    o.x = x + m.err * 0.3 * (z ? 1 : 0);
    o.y = z + m.err * 0.3 * (x ? 1 : 0);
    if (ready && ((d < T.throwDist * 0.8 && b.hx * x + b.hz * z > 0.8) || left < 0.2 + (m.err + 0.5) * 0.15))
      o.r = false;
    return o;
  }
  private dive(b: Body, m: Mind, fresh: boolean) {
    const o = this.out,
      s = this.s;
    if (fresh) {
      m.wait = 0.35 + this.rnd() * 0.8;
      m.ax = (this.rnd() + this.rnd() - 1) * m.st.aim * 2;
      m.az = (this.rnd() + this.rnd() - 1) * m.st.aim * 2;
    }
    m.wait -= 1 / 60;
    let best = -1e9,
      x = 0,
      z = 0;
    for (const q of s.p) {
      if (q === b || away(q) || q.st === 'perch' || q.st === 'climb') continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z);
      if (d > T.leapMax + 1) continue;
      let v = -d * 0.12 + (q.st === 'down' ? 1.5 : 0) + (q.i === m.foe ? 0.5 : 0) - (q.safe > 0.6 ? 2 : 0);
      for (const w of s.p) if (w !== q && w !== b && !away(w) && Math.hypot(w.x - q.x, w.z - q.z) < T.leapHit) v++;
      if (v > best) {
        best = v;
        x = q.x + q.vx * 0.35;
        z = q.z + q.vz * 0.35;
      }
    }
    x += m.ax;
    z += m.az;
    const dx = (x - b.x) / T.leapMax,
      dz = (z - b.z) / T.leapMax,
      k = Math.max(1, Math.hypot(dx, dz));
    o.x = dx / k;
    o.y = dz / k;
    if (m.wait <= 0 && (best > -1e8 || m.wait < -1.2)) o.tap = true;
    return o;
  }

  /* ---- thinking ---- */
  private rest(m: Mind, seconds: number) {
    m.mode = 'rest';
    m.left = seconds;
    if (this.rnd() < 0.5) m.side = -m.side;
  }
  private go(b: Body, x: number, z: number, k: number) {
    const d = Math.hypot(x - b.x, z - b.z) || 1;
    this.out.x = ((x - b.x) / d) * k;
    this.out.y = ((z - b.z) / d) * k;
  }
  private plan(b: Body, m: Mind) {
    const s = this.s;
    let best = 1e9;
    m.foe = -1;
    for (const e of s.p) {
      if (e === b || e.st === 'gone') continue;
      const low = e.life <= T.low;
      let v =
        Math.hypot(e.x - b.x, e.z - b.z) +
        this.rnd() * 2.6 +
        (e.safe > 0.3 ? 2 : 0) +
        (away(e) ? 7 : e.st === 'leap' || e.st === 'climb' || e.st === 'held' ? 4 : 0);
      v -= low ? 2.6 : (e.life / T.life) * 1.6;
      if (e.st === 'down' && m.mode === 'grab') v -= 1.5;
      if (v < best) {
        best = v;
        m.foe = e.i;
      }
    }
    if (m.alert > 0) return;
    for (const e of s.p) {
      if (e === b) continue;
      if (e.st === 'leap') {
        const x = b.x - e.tx,
          z = b.z - e.tz,
          d = Math.hypot(x, z) || 1;
        if (d > T.leapHit + 0.3) continue;
        m.alert = 0.9;
        if (this.rnd() < m.st.dodge) {
          m.dodge = 0.35;
          m.dx = x / d;
          m.dz = z / d;
        }
        return;
      }
      if (e.fast > 0) {
        const x = b.x - e.x,
          z = b.z - e.z,
          d = Math.hypot(x, z),
          v = Math.hypot(e.vx, e.vz) || 1;
        if (d > 5 || (x * e.vx + z * e.vz) / (v * (d || 1)) < 0.9) continue;
        m.alert = 0.8;
        if (this.rnd() < m.st.dodge) {
          const k = x * e.vz - z * e.vx < 0 ? -1 : 1;
          m.dodge = 0.28;
          m.dx = (e.vz / v) * k;
          m.dz = (-e.vx / v) * k;
        }
        return;
      }
    }
  }
  private choose(b: Body, m: Mind) {
    const s = this.s,
      w = this.w,
      st = m.st,
      e = m.foe >= 0 ? s.p[m.foe]! : null;
    m.drop = -1;
    let best = st.greed;
    for (const q of s.drops) {
      if (!q.on || (q.kind !== 'heart' && b.power)) continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z) - (q.kind === 'heart' ? (1 - b.life / T.life) * 4 : 0);
      if (d < best && (q.kind !== 'heart' || b.life < T.life * 0.85)) {
        best = d;
        m.drop = q.i;
      }
    }
    if (m.drop >= 0) {
      m.mode = 'drop';
      m.left = 2.6;
      return;
    }
    let crowd = false;
    for (const p of s.p) {
      if (p === b || away(p)) continue;
      if (p.st === 'down') crowd = true;
      for (const q of s.p) if (q.i > p.i && q !== b && !away(q) && Math.hypot(p.x - q.x, p.z - q.z) < 2) crowd = true;
    }
    const cx = b.x > 0 ? 1 : 0,
      cz = b.z > 0 ? 2 : 0;
    m.corner = cx | cz;
    const cd = Math.hypot(b.x - (cx ? T.hw : -T.hw), b.z - (cz ? T.hd : -T.hd)),
      low = b.life <= T.low;
    w[0] = st.brawl;
    w[1] = st.grab * (e && (e.life <= T.low || e.st === 'down') ? 2.2 : 1);
    w[2] = st.rope * (low ? 0.5 : 1);
    w[3] = cd > 5.5 ? 0 : st.corner * (crowd ? 2 : 0.5) * (low ? 0.6 : 1);
    if (b.power === 'chair') {
      w[0] *= 4;
    }
    let r = this.rnd() * (w[0]! + w[1]! + w[2]! + w[3]!),
      k = 0;
    while (k < 3 && (r -= w[k]!) > 0) k++;
    m.mode = (['brawl', 'grab', 'rope', 'corner'] as const)[k]!;
    m.left = [2.4, 2, 2.6, 1.9][k]! * (0.8 + this.rnd() * 0.4);
    m.burst = 2 + ((this.rnd() * 3) | 0);
    if (k === 2 && e) {
      const dx = e.x - b.x,
        dz = e.z - b.z;
      m.wall = Math.abs(dx) * 0.8 > Math.abs(dz) ? (dx > 0 ? 3 : 1) : dz > 0 ? 0 : 2;
    } // back off to the rope behind, so the fling goes through the foe
  }
  /** Does not lean on the ropes by accident. */
  private inside(b: Body, room: number) {
    const o = this.out,
      X = T.hw - T.radius - room * (b.life <= T.low ? 1.7 : 1),
      Z = T.hd - T.radius - room * (b.life <= T.low ? 1.3 : 1);
    if (Math.abs(b.x) > X && o.x * b.x > 0) o.x *= -0.35;
    if (Math.abs(b.z) > Z && o.y * b.z > 0) o.y *= -0.35;
  }
  private stuck(b: Body, m: Mind) {
    if ((this.s.n + b.i * 7) % 45) return;
    if (Math.hypot(b.x - m.sx, b.z - m.sz) < 0.25 && Math.hypot(this.out.x, this.out.y) > 0.5) {
      const a = this.rnd() * 6.283;
      m.jog = 0.35;
      m.jx = Math.cos(a);
      m.jz = Math.sin(a);
      m.left = Math.min(m.left, 0.3);
    }
    m.sx = b.x;
    m.sz = b.z;
  }
}
