import type { BotMove } from '../../shared/types';
import { onLand } from './arenas';
import { Field } from './nav';
import type { Body, Sim } from './sim';
import { T } from './tuning';

/** react: how old the picture in their head is. dash: distance at which they jump. aim: error in radians. cut: heads you off instead of following. nerve: keeps cool when cornered. rest: seconds of doubt before each try, which also evens out the seats. */
interface Style {
  react: number;
  dash: [number, number];
  aim: number;
  cut: number;
  nerve: number;
  rough: number;
  rest: number;
}
export const STYLES: Style[] = [
  { react: 0.13, dash: [2.1, 3.8], aim: 0.3, cut: 0.1, nerve: 0.6, rough: 0.5, rest: 1.95 }, // brave: jumps from far away
  { react: 0.2, dash: [1.6, 2.8], aim: 0.14, cut: 0.85, nerve: 0.8, rough: 0.05, rest: 1.2 }, // sneaky: waits round the corner
  { react: 0.29, dash: [1.7, 3.2], aim: 0.14, cut: 0.35, nerve: 0.8, rough: 0.2, rest: 0.24 }, // slow to react, solid aim
  { react: 0.18, dash: [1.7, 3.4], aim: 0.32, cut: 0.4, nerve: 0.85, rough: 0.6, rest: 1.25 }, // clumsy bully
  { react: 0.17, dash: [1.5, 2.7], aim: 0.2, cut: 0.6, nerve: 0.8, rough: 0.1, rest: 1.47 }, // careful
  { react: 0.22, dash: [2.2, 3.8], aim: 0.22, cut: 0.7, nerve: 0.6, rough: 0.3, rest: 0.98 }, // gambler
  { react: 0.26, dash: [1.6, 2.9], aim: 0.14, cut: 0.15, nerve: 0.95, rough: 0.15, rest: 0.29 }, // calm
  { react: 0.15, dash: [1.9, 3.5], aim: 0.3, cut: 0.5, nerve: 0.65, rough: 0.35, rest: 1.45 }, // jumpy
];
interface Mind {
  st: Style;
  own: Field;
  foes: Field;
  wake: number;
  range: number;
  wait: number;
  goal: number;
  path: Int16Array;
  len: number;
  plan: boolean;
  tx: number;
  tz: number;
  near: number;
  brace: number;
  held: number;
  jog: number;
  jx: number;
  jz: number;
  sx: number;
  sz: number;
  phase: number;
  pounce: boolean;
}
const EVERY = 12,
  LOG = 40;

export class Bots {
  private m: Mind[];
  private out: BotMove & { x: number; y: number; tap: boolean } = { x: 0, y: 0, tap: false };
  private log: Float32Array;
  private from: number[] = [];
  private late: number[] = [];
  private seen = -1;
  constructor(
    private s: Sim,
    seats: number[],
    private rnd: () => number,
  ) {
    const n = s.nav.n;
    this.log = new Float32Array(LOG * s.p.length * 2);
    this.m = seats.map(seat => {
      const st = STYLES[seat % 8]!;
      return {
        st,
        own: new Field(n),
        foes: new Field(n),
        wake: (6 + (st.react + rnd() * 0.3) * 60) | 0,
        range: 2.5,
        wait: 0,
        goal: -1,
        path: new Int16Array(160),
        len: 0,
        plan: true,
        tx: 0,
        tz: 0,
        near: 0,
        brace: -1,
        held: 0,
        jog: 0,
        jx: 0,
        jz: 0,
        sx: 99,
        sz: 99,
        phase: rnd() * 6,
        pounce: false,
      };
    });
  }
  move(i: number): BotMove {
    const s = this.s,
      b = s.p[i]!,
      m = this.m[i]!,
      o = this.out;
    o.x = o.y = 0;
    o.tap = false;
    if (this.seen !== s.n) {
      this.seen = s.n;
      this.record();
    }
    if (b.out > 0 || b.stun > 0 || s.over) {
      m.wait = 0;
      m.plan = true;
      return o;
    }
    if (s.n < m.wake) return o;
    const mine = s.wearer === i;
    if (m.plan || (s.n + i * 5) % EVERY === 0) {
      m.plan = false;
      if (mine) this.planFlee(i, b, m);
      else this.planHunt(i, b, m);
    }
    if (m.jog > 0) {
      m.jog--;
      o.x = m.jx;
      o.y = m.jz;
    } else if (mine) this.flee(b, m);
    else this.hunt(b, m);
    this.dodgeArm(b, m);
    if (!o.tap) this.keepDry(b);
    if ((s.n + i * 7) % 36 === 0) {
      const want = Math.hypot(o.x, o.y) > 0.5;
      if (want && m.jog <= 0 && Math.hypot(b.x - m.sx, b.z - m.sz) < 0.4) {
        const a = this.rnd() * 6.283;
        m.jog = 14;
        m.jx = Math.cos(a);
        m.jz = Math.sin(a);
        if (s.crates.length && b.cd <= 0 && !mine) o.tap = true;
      }
      m.sx = b.x;
      m.sz = b.z;
    }
    return o;
  }
  private record() {
    const k = (this.s.n % LOG) * this.s.p.length * 2;
    this.s.p.forEach((b, i) => {
      this.log[k + i * 2] = b.x;
      this.log[k + i * 2 + 1] = b.z;
    });
  }
  /** Where somebody was `sec` seconds ago. */
  private past(i: number, sec: number, axis: 0 | 1) {
    const s = this.s,
      n = Math.max(0, s.n - Math.min(LOG - 2, Math.round(sec * 60)));
    return this.log[(n % LOG) * s.p.length * 2 + i * 2 + axis]!;
  }
  private go(b: Body, x: number, z: number) {
    const d = Math.hypot(x - b.x, z - b.z);
    if (d > 0.02) {
      this.out.x = (x - b.x) / d;
      this.out.y = (z - b.z) / d;
    }
  }

  /** Walks down a field towards its source, cutting corners where the way is clear. */
  private follow(b: Body, f: Field) {
    const nav = this.s.nav;
    let c = nav.at(b.x, b.z),
      px = nav.x(c),
      pz = nav.z(c);
    for (let k = 0; k < 12; k++) {
      const n = f.next[c]!;
      if (n < 0) break;
      if (nav.link[c] === n) {
        if (k < 2 || nav.clear(b.x, b.z, nav.x(c), nav.z(c))) this.door(c, k);
        return;
      }
      const x = nav.x(n),
        z = nav.z(n);
      if (k > 0 && !nav.clear(b.x, b.z, x, z)) break;
      px = x;
      pz = z;
      c = n;
    }
    this.go(b, px, pz);
  }
  private door(c: number, k: number) {
    const nav = this.s.nav,
      b = this.s.p[this.cur]!;
    for (const d of this.s.a.doors)
      if (nav.at(d.x + d.nx * 0.8, d.z + d.nz * 0.8) === c) {
        const far = k > 2 ? 0.8 : 0;
        this.go(b, d.x + d.nx * far, d.z + d.nz * far);
      }
  }
  private cur = 0;

  private planHunt(i: number, b: Body, m: Mind) {
    const s = this.s,
      nav = s.nav,
      c = s.crown,
      w = s.wearer;
    m.pounce = false;
    this.from.length = 0;
    if (w < 0) {
      m.tx = c.x;
      m.tz = c.z;
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      for (const o of s.p)
        if (o !== b && o.out <= 0 && Math.hypot(o.x - c.x, o.z - c.z) < d + 0.3 && d < 3.4 && d > 1.4)
          m.pounce = this.rnd() < 0.16 + m.st.rough * 0.25;
    } else {
      const e = s.p[w]!,
        wx = this.past(w, m.st.react, 0),
        wz = this.past(w, m.st.react, 1),
        d = Math.hypot(wx - b.x, wz - b.z);
      let closer = 0;
      for (const o of s.p) if (o !== b && o !== e && o.out <= 0 && Math.hypot(o.x - e.x, o.z - e.z) < d) closer++;
      const cut = closer > 0 && closer < 4 && d > 2.6 && (m.st.cut > 0.5 || (i + ((s.t / 6) | 0)) % 3 === 0),
        lead = cut ? Math.min(5.5, 2 + d * 0.6) : Math.min(1.6, d * 0.25),
        v = Math.hypot(e.vx, e.vz);
      m.tx = wx;
      m.tz = wz;
      if (v > 1) {
        m.tx += (e.vx / v) * lead;
        m.tz += (e.vz / v) * lead;
      }
      if (!cut && closer > 2) {
        const q = i * 2.4 + s.t * 0.25;
        m.tx = wx + Math.cos(q) * 3.3;
        m.tz = wz + Math.sin(q) * 3.3;
      } // the pack is big enough, so close in from another side
      else if (!cut && closer > 1 && d > 3) {
        const k = (i % 2 ? 1 : -1) * 1.6;
        m.tx += ((wz - b.z) / d) * k;
        m.tz -= ((wx - b.x) / d) * k;
      }
      // Now and then shove a rival instead.
      if (d > 3.5 && b.cd <= 0)
        for (const o of s.p)
          if (
            o !== b &&
            o !== e &&
            o.out <= 0 &&
            o.prot <= 0 &&
            Math.hypot(o.x - b.x, o.z - b.z) < 2.1 &&
            this.rnd() < m.st.rough * 0.12
          ) {
            m.pounce = true;
            m.tx = o.x;
            m.tz = o.z;
          }
    }
    this.from[0] = nav.at(m.tx, m.tz);
    nav.fill(m.own, this.from, undefined, 1);
    m.near = 0;
  }
  private hunt(b: Body, m: Mind) {
    const s = this.s,
      nav = s.nav,
      c = s.crown,
      w = s.wearer,
      o = this.out;
    this.cur = b.i;
    if (m.pounce && b.cd <= 0) {
      m.pounce = false;
      this.go(b, m.tx, m.tz);
      if (nav.clear(b.x, b.z, b.x + o.x * 1.6, b.z + o.y * 1.6)) {
        o.tap = true;
        return;
      }
    }
    if (w < 0) {
      const d = Math.hypot(c.x - b.x, c.z - b.z);
      if (d < 1.9) {
        if (c.s !== 'air' || d > 0.5) this.go(b, c.x, c.z);
      } else this.follow(b, m.own);
      return;
    }
    const e = s.p[w]!,
      x = this.past(w, m.st.react, 0) + e.vx * m.st.react * 0.8,
      z = this.past(w, m.st.react, 1) + e.vz * m.st.react * 0.8,
      d = Math.hypot(x - b.x, z - b.z),
      sees = nav.clear(b.x, b.z, x, z);
    if (d < 2.6 && sees) this.go(b, x, z);
    else this.follow(b, m.own);
    if (e.safe > 0.12 && d < 1.9) {
      const k = 1.9 - d;
      o.x -= ((x - b.x) / (d || 1)) * k * 2;
      o.y -= ((z - b.z) / (d || 1)) * k * 2;
    } // no use touching them yet, so keep a jump away
    if (d > 1.7)
      for (const q of s.p)
        if (q !== b && q !== e && q.out <= 0) {
          const qx = b.x - q.x,
            qz = b.z - q.z,
            g = Math.hypot(qx, qz);
          if (g < 1.5 && g > 0.01) {
            o.x += (qx / g) * (1.5 - g) * 0.9;
            o.y += (qz / g) * (1.5 - g) * 0.9;
          }
        }
    if (b.cd > 0 || e.safe > 0.05 || d > m.range || !sees) {
      if (d > m.range + 1) m.wait = 0;
      return;
    }
    if (m.wait <= 0) {
      m.wait = (2 + this.rnd() * 1.3 * m.st.rest * 60) | 0;
      return;
    }
    if (--m.wait > 0) return;
    const lead = Math.min(0.2, (d / (T.dashDist / T.dashTime)) * 0.9),
      a = Math.atan2(z + e.vz * lead - b.z, x + e.vx * lead - b.x) + (this.rnd() + this.rnd() - 1) * m.st.aim * 1.6;
    o.x = Math.cos(a);
    o.y = Math.sin(a);
    m.range = m.st.dash[0] + this.rnd() * (m.st.dash[1] - m.st.dash[0]);
    if (s.a.land && !onLand(s.a, b.x + o.x * 2.7, b.z + o.y * 2.7, 0.3) && this.rnd() > 0.12) return;
    o.tap = true;
  }

  private planFlee(i: number, b: Body, m: Mind) {
    const s = this.s,
      nav = s.nav;
    let n = 0;
    for (const o of s.p)
      if (o !== b && o.out <= 0) {
        this.from[n] = nav.at(o.x, o.z);
        this.late[n] = (Math.max(0, o.stun) * T.run * 20) | 0;
        n++;
      }
    if (!n) {
      this.from[0] = nav.at(b.x, b.z);
      this.late[0] = 0;
      n = 1;
    }
    nav.fill(m.foes, this.from, this.late, n);
    this.from[0] = nav.at(b.x, b.z);
    nav.fill(m.own, this.from, undefined, 1);
    const F = nav.free,
      foes = m.foes.d,
      own = m.own,
      me = this.from[0]!;
    let best = -1e9,
      goal = -1;
    for (let k = 0; k < 28; k++) {
      const c = k ? F[(this.rnd() * F.length) | 0]! : m.goal;
      if (c < 0 || c === me || own.d[c]! > 420) continue;
      let room = 60;
      for (let q = c, g = 0; q !== me && q >= 0 && g < 90; q = own.next[q]!, g++) {
        const v = foes[q]! - own.d[q]! * 1.08;
        if (v < room) room = v;
      }
      const v =
        room * 1.3 +
        Math.min(foes[c]!, 150) * 0.5 -
        own.d[c]! * 0.04 +
        (k ? 0 : 14) +
        this.rnd() * 18 -
        ((nav.x(c) / s.a.hw) * (nav.z(c) / s.a.hd)) ** 2 * 80;
      if (v > best) {
        best = v;
        goal = c;
      } // corners are traps
    }
    m.goal = goal;
    m.len = 0;
    if (goal >= 0) {
      let q = goal,
        g = 0;
      while (q >= 0 && g < 160) {
        m.path[g++] = q;
        if (q === me) break;
        q = own.next[q]!;
      }
      m.len = g;
    }
  }
  private flee(b: Body, m: Mind) {
    const s = this.s,
      nav = s.nav,
      o = this.out;
    this.cur = b.i;
    if (m.len) {
      let t = m.path[0]!,
        k = 0;
      const x0 = m.len - 1;
      let at = x0,
        bd = 1e9;
      for (let q = x0; q >= Math.max(0, x0 - 12); q--) {
        const d = Math.hypot(nav.x(m.path[q]!) - b.x, nav.z(m.path[q]!) - b.z);
        if (d < bd) {
          bd = d;
          at = q;
        }
      }
      t = m.path[Math.max(0, at - 1)]!;
      for (let q = at; q >= Math.max(0, at - 9); q--, k++) {
        const c = m.path[q]!;
        if (q > 0 && nav.link[c] === m.path[q - 1]!) {
          this.door(c, k);
          t = -1;
          break;
        }
        if (k > 1 && !nav.clear(b.x, b.z, nav.x(c), nav.z(c))) break;
        t = c;
      }
      if (t >= 0) this.go(b, nav.x(t), nav.z(t));
      if (at === 0) m.plan = true;
    } else m.plan = true;
    let near = 9,
      fx = 0,
      fz = 0,
      close = 0;
    for (const e of s.p) {
      if (e === b || e.out > 0 || e.stun > 0.25) continue;
      const x = this.past(e.i, m.st.react * 0.6, 0) - b.x,
        z = this.past(e.i, m.st.react * 0.6, 1) - b.z,
        d = Math.hypot(x, z);
      if (d < near) {
        near = d;
        fx = x / d;
        fz = z / d;
      }
      if (d < 2.6) close++;
    }
    if (near < 2.2) {
      const k = (2.2 - near) * 0.55,
        x = o.x - fx * k,
        z = o.y - fz * k,
        d = Math.hypot(x, z) || 1;
      if (nav.clear(b.x, b.z, b.x + (x / d) * 0.9, b.z + (z / d) * 0.9)) {
        o.x = x / d;
        o.y = z / d;
      }
    }
    if (near > 3.2) {
      m.brace = -1;
      return;
    }
    if (b.cd > 0 || b.safe > 0.3 || near > 2.5) return;
    if (m.brace < 0) m.brace = this.rnd() < m.st.nerve ? (1 + (this.rnd() * 0.22 + m.st.react * 0.4) * 60) | 0 : 70; // some freeze
    if (--m.brace > 0) return;
    m.brace = 45;
    let best = -1e9,
      bx = o.x,
      bz = o.y; // ram one chaser out of the way, or jump into the open
    for (let q = 0; q < 12; q++) {
      const a = (q / 12) * 6.283,
        x = Math.cos(a),
        z = Math.sin(a),
        ex = b.x + x * 2.6,
        ez = b.z + z * 2.6;
      if (!nav.clear(b.x, b.z, ex, ez)) continue;
      let v = 9;
      for (const e of s.p) if (e !== b && e.out <= 0) v = Math.min(v, Math.hypot(e.x - ex, e.z - ez));
      v += (x * o.x + z * o.y) * 0.5;
      if (near < 1.9 && x * fx + z * fz > 0.8) v += close > 1 ? 0.6 : 1.6;
      v += this.rnd() * 0.8;
      if (v > best) {
        best = v;
        bx = x;
        bz = z;
      }
    }
    if (best > -1e8) {
      o.x = bx;
      o.y = bz;
      o.tap = true;
    }
  }

  private dodgeArm(b: Body, m: Mind) {
    const A = this.s.a.arm,
      o = this.out;
    if (!A) return;
    const r = Math.hypot(b.x, b.z);
    if (r > A.len + 1.1) return;
    let d = (Math.atan2(b.z, b.x) - this.s.arm) % Math.PI;
    if (d < 0) d += Math.PI; // how far ahead of the next arm we are
    const see = 0.5 + 0.35 * (1 - m.st.react),
      k = d < see ? (see - d) * 2.4 : 0;
    if (k > 0 && r < A.len + 0.7 && Math.sin(this.s.t * 1.7 + m.phase) > -0.75) {
      o.x += (-b.z / r) * k + (b.x / r) * k * 0.7;
      o.y += (b.x / r) * k + (b.z / r) * k * 0.7;
    } else if (Math.PI - d < 0.45 && r < A.len + 0.9 && r > 1.4) {
      const t = (o.x * -b.z + o.y * b.x) / r;
      if (t < 0) {
        o.x -= (-b.z / r) * t * 0.9;
        o.y -= (b.x / r) * t * 0.9;
      }
    }
  }
  private keepDry(b: Body) {
    const a = this.s.a,
      o = this.out;
    if (!a.land) return;
    const m = Math.hypot(o.x, o.y);
    if (m < 0.05) return;
    const x = o.x / m,
      z = o.y / m,
      look = 0.55;
    if (onLand(a, b.x + x * look, b.z + z * look)) return;
    for (const t of [0.6, -0.6, 1.1, -1.1, 1.6, -1.6, 2.4, -2.4]) {
      const c = Math.cos(t),
        s = Math.sin(t),
        nx = x * c - z * s,
        nz = x * s + z * c;
      if (onLand(a, b.x + nx * look, b.z + nz * look)) {
        o.x = nx;
        o.y = nz;
        return;
      }
    }
    o.x = o.y = 0;
  }
}
