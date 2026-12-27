import type { BotMove } from '../../shared/types';
import type { Body, Item, Sim } from './sim';
import { T } from './tune';

/** aim: error in radians. react: how old the picture in their head is. gap: distance they like to fight at. greed: how far they go for a bonus. burst / rest: seconds of shooting and of moving about. dodge: chance to notice a shot coming. */
interface Style {
  aim: number;
  react: number;
  gap: number;
  greed: number;
  burst: number;
  rest: number;
  dodge: number;
}
export const STYLES: Style[] = [
  { aim: 0.5, react: 0.16, gap: 3.4, greed: 5, burst: 0.9, rest: 1.6, dodge: 0.3 }, // charges in
  { aim: 0.4, react: 0.24, gap: 5.6, greed: 5, burst: 0.8, rest: 1.6, dodge: 0.5 }, // keeps away and waits
  { aim: 0.42, react: 0.28, gap: 4.6, greed: 7, burst: 0.9, rest: 1.5, dodge: 0.4 }, // steady
  { aim: 0.54, react: 0.18, gap: 3.8, greed: 9, burst: 1.05, rest: 1.45, dodge: 0.3 }, // wild, loves a bonus
  { aim: 0.42, react: 0.22, gap: 5.2, greed: 5, burst: 0.8, rest: 1.6, dodge: 0.55 }, // careful
  { aim: 0.47, react: 0.2, gap: 4.2, greed: 9, burst: 0.95, rest: 1.5, dodge: 0.35 }, // greedy
  { aim: 0.42, react: 0.28, gap: 4.8, greed: 6, burst: 0.85, rest: 1.6, dodge: 0.4 }, // calm
  { aim: 0.51, react: 0.15, gap: 3.7, greed: 6, burst: 0.95, rest: 1.5, dodge: 0.4 }, // jumpy
];
interface Mind {
  st: Style;
  foe: number;
  item: Item | null;
  think: number;
  mode: number;
  shooting: boolean;
  side: number;
  err: number;
  errT: number;
  dodge: number;
  dx: number;
  dz: number;
  sx: number;
  sz: number;
  jog: number;
  jx: number;
  jz: number;
}

export class Bots {
  private m: Mind[];
  private out: BotMove & { x: number; y: number; r: boolean } = { x: 0, y: 0, r: false };
  constructor(
    private s: Sim,
    seats: number[],
    private rnd: () => number,
  ) {
    this.m = seats.map(seat => ({
      st: STYLES[seat % 8]!,
      foe: -1,
      item: null,
      think: 0,
      mode: 0.3 + rnd() * 0.6,
      shooting: false,
      side: rnd() < 0.5 ? -1 : 1,
      err: 0,
      errT: 0,
      dodge: 0,
      dx: 0,
      dz: 0,
      sx: 99,
      sz: 99,
      jog: 0,
      jx: 0,
      jz: 0,
    }));
  }
  move(i: number): BotMove {
    const s = this.s,
      b = s.p[i]!,
      m = this.m[i]!,
      o = this.out,
      dt = 1 / 60;
    o.x = o.y = 0;
    o.r = false;
    if (b.out > 0 || s.over) {
      m.foe = -1;
      m.shooting = false;
      m.mode = 0.4 + this.rnd() * 0.4;
      m.jog = 0;
      return o;
    }
    if ((m.think -= dt) <= 0) {
      m.think = 0.25 + this.rnd() * 0.3;
      this.plan(b, m);
    }
    if ((m.mode -= dt) <= 0) {
      m.shooting = !m.shooting;
      m.mode = (m.shooting ? m.st.burst : m.st.rest) * (0.6 + this.rnd() * 0.8);
      if (!m.shooting && this.rnd() < 0.5) m.side = -m.side;
    }
    if ((m.errT -= dt) <= 0) {
      m.errT = 0.3 + this.rnd() * 0.25;
      m.err = (this.rnd() + this.rnd() - 1) * m.st.aim * 1.5;
    }
    const e = m.foe >= 0 ? s.p[m.foe]! : null;
    if (e && e.out > 0) {
      m.think = 0;
    }
    if (m.jog > 0) {
      m.jog -= dt;
      o.x = m.jx;
      o.y = m.jz;
      return o;
    }
    if (m.dodge > 0) {
      m.dodge -= dt;
      o.x = m.dx;
      o.y = m.dz;
      this.around(b, 0.9);
      return o;
    }
    if (m.item?.on) {
      this.go(b, m.item.x, m.item.z);
      this.around(b, 1);
      this.stuck(b, m);
      return o;
    }
    if (!e || e.out > 0) {
      this.go(b, Math.sin(s.t * 0.7 + i * 2) * 5, Math.cos(s.t * 0.9 + i) * 3);
      this.around(b, 1);
      return o;
    }
    const x = e.x - e.vx * m.st.react * 0.5,
      z = e.z - e.vz * m.st.react * 0.5,
      d = Math.hypot(x - b.x, z - b.z) || 1,
      sees = d < T.range - 1 && s.clear(b.x, b.z, x, z, 0.15);
    if (m.shooting && sees && e.shield <= 0.2) {
      const a = Math.atan2(z - b.z, x - b.x) + m.err,
        k = d > m.st.gap ? 0.75 : 0.22;
      o.x = Math.cos(a) * k;
      o.y = Math.sin(a) * k;
      o.r = true;
      return o;
    }
    const ux = (x - b.x) / d,
      uz = (z - b.z) / d,
      near = d < m.st.gap - 0.8 ? -0.8 : d > m.st.gap + 0.8 || !sees ? 0.9 : 0,
      turn = sees ? 0.8 : 0.45;
    o.x = ux * near - uz * m.side * turn;
    o.y = uz * near + ux * m.side * turn;
    this.around(b, 1);
    this.stuck(b, m);
    return o;
  }
  private go(b: Body, x: number, z: number) {
    const d = Math.hypot(x - b.x, z - b.z) || 1;
    this.out.x = (x - b.x) / d;
    this.out.y = (z - b.z) / d;
  }
  private plan(b: Body, m: Mind) {
    const s = this.s;
    let best = 1e9;
    m.foe = -1;
    for (const e of s.p) {
      if (e === b || e.out > 0) continue;
      let v = Math.hypot(e.x - b.x, e.z - b.z) + this.rnd() * 4 + (e.shield > 0 ? 5 : 0) - (s.lead === e.i ? 1.5 : 0);
      if (!s.clear(b.x, b.z, e.x, e.z, 0)) v += 2.5;
      if (v < best) {
        best = v;
        m.foe = e.i;
      }
    }
    m.item = null;
    best = m.st.greed;
    for (const o of s.items) {
      if (!o.on || (o.kind === 'heart' ? b.hp > T.life * 0.67 : b.gun !== 'pistol')) continue;
      const d = Math.hypot(o.x - b.x, o.z - b.z) - (o.kind === 'heart' ? 2 : 0);
      if (d < best) {
        best = d;
        m.item = o;
      }
    }
    for (const q of s.shots) {
      if (!q.on || q.by === b.i) continue;
      const x = b.x - q.x,
        z = b.z - q.z,
        v = Math.hypot(q.vx, q.vz),
        along = (x * q.vx + z * q.vz) / v;
      if (along < 0.5 || along > 5) continue;
      const side = (x * q.vz - z * q.vx) / v;
      if (Math.abs(side) > 0.8 || this.rnd() > m.st.dodge) continue;
      const k = side < 0 ? -1 : 1;
      m.dx = (q.vz / v) * k;
      m.dz = (-q.vx / v) * k;
      m.dodge = 0.22;
      break;
    }
  }
  /** Steers clear of rocks and the edge. */
  private around(b: Body, k: number) {
    const o = this.out;
    for (const r of this.s.rocks) {
      if (r.gone > 0) continue;
      const x = b.x - r.x,
        z = b.z - r.z,
        d = Math.hypot(x, z) || 1,
        g = d - r.r - T.radius;
      if (g > 1.1 || o.x * x + o.y * z > 0) continue;
      const f = (1.1 - g) * k,
        t = x * o.y - z * o.x < 0 ? -1 : 1;
      o.x += (x / d) * f * 0.6 - (z / d) * f * t;
      o.y += (z / d) * f * 0.6 + (x / d) * f * t;
    }
    if (b.x > T.hw - 1.4 && o.x > 0) o.x *= -0.4;
    if (b.x < 1.4 - T.hw && o.x < 0) o.x *= -0.4;
    if (b.z > T.hd - 1.3 && o.y > 0) o.y *= -0.4;
    if (b.z < 1.3 - T.hd && o.y < 0) o.y *= -0.4;
    const m = Math.hypot(o.x, o.y);
    if (m > 0.05) {
      o.x /= m;
      o.y /= m;
    }
  }
  private stuck(b: Body, m: Mind) {
    if ((this.s.n + b.i * 7) % 40) return;
    if (Math.hypot(b.x - m.sx, b.z - m.sz) < 0.5) {
      const a = this.rnd() * 6.283;
      m.jog = 0.3;
      m.jx = Math.cos(a);
      m.jz = Math.sin(a);
    }
    m.sx = b.x;
    m.sz = b.z;
  }
}
