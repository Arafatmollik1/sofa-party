import type { BotMove, GameContext, Player } from '../../shared/types';
import { clamp, lerp } from '../../tv/kit/math';
import { Rink, type Tile } from './rink';
import { PERSONA, T } from './tune';

interface Brain {
  aim: boolean;
  t: number;
  dur: number;
  x: number;
  z: number;
  pow: number;
  target: Body | null;
  flee: boolean;
  danger: number;
  react: number;
  wob: number;
}
export interface Body {
  readonly p: Player;
  readonly i: number;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  mode: 'ice' | 'fall' | 'swim';
  modeT: number;
  air: number;
  airMax: number;
  cool: number;
  coolMax: number;
  stun: number;
  knock: number;
  buf: number;
  bx: number;
  bz: number;
  off: number;
  outAt: number;
  place: number;
  aiming: boolean;
  ax: number;
  az: number;
  pow: number;
  hx: number;
  hz: number;
  brain: Brain;
  teeter: number;
  sx: number;
  sz: number;
}
export interface Snow {
  on: boolean;
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  t: number;
  dur: number;
  from: number;
}
export interface Bird {
  x: number;
  z: number;
  vx: number;
  vz: number;
  gx: number;
  gz: number;
  on: boolean;
  y: number;
  vy: number;
  leaving: boolean;
  hitT: number;
  think: number;
}
/** What the picture needs to know. Absent while fast-forwarding. */
export interface Show {
  dash(b: Body, pow: number): void;
  hit(a: Body, b: Body, force: number, x: number, z: number): void;
  fall(b: Body): void;
  splash(b: Body): void;
  crack(t: Tile): void;
  sink(t: Tile): void;
  thrown(b: Body): void;
  snowHit(s: Snow, b: Body): void;
  snowLand(s: Snow, ice: boolean): void;
  bird(b: Body, x: number, z: number): void;
  birdDive(): void;
  over(winners: Body[]): void;
}
const NONE: BotMove = {};
/** How far a slide goes from speed v. */
const slide = (v: number) => v / T.drag - (T.stop / (T.drag * T.drag)) * Math.log(1 + (T.drag * v) / T.stop);
const flown = (v: number, t: number) =>
  ((v + T.stop / T.drag) / T.drag) * (1 - Math.exp(-T.drag * t)) - (T.stop * t) / T.drag;
const speedOf = (pow: number) => lerp(T.dashMin, T.dashMax, pow),
  leapOf = (pow: number) => lerp(T.leapMin, T.leapMax, pow);
/** The pad only fires above 0.18, so the range starts there. */
const power = (m: number) => clamp((m - 0.18) / 0.8, 0, 1);

export class Sim {
  readonly rink: Rink;
  readonly bodies: Body[];
  readonly snow: Snow[] = Array.from({ length: 16 }, () => ({
    on: false,
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dz: 0,
    t: 0,
    dur: 1,
    from: 0,
  }));
  bird: Bird | null = null;
  done = false;
  show: Show | null = null;
  readonly kind: number;
  private endT = -1;
  private end = { x: 0, z: 0, tile: null as Tile | null, ok: true };
  constructor(private ctx: GameContext) {
    const r = ctx.random;
    this.kind = ((ctx.round - 1) % 5) + 1;
    this.rink = new Rink(ctx.round, ctx.players.length, r);
    this.bodies = ctx.players.map((p, i) => {
      const s = this.rink.spawns[i]!,
        d = Math.hypot(s.x, s.z) || 1;
      return {
        p,
        i,
        x: s.x,
        z: s.z,
        y: 0,
        vx: 0,
        vz: 0,
        vy: 0,
        mode: 'ice',
        modeT: 0,
        air: 0,
        airMax: 1,
        cool: 0,
        coolMax: 1,
        stun: 0,
        knock: 0,
        buf: 0,
        bx: 0,
        bz: 0,
        off: 0,
        outAt: -1,
        place: 0,
        teeter: 0,
        sx: s.x,
        sz: s.z,
        aiming: false,
        ax: 0,
        az: 0,
        pow: 0,
        hx: -s.x / d,
        hz: -s.z / d,
        brain: {
          aim: false,
          t: 0.35 + r() * 1.1,
          dur: 0,
          x: 0,
          z: 0,
          pow: 0,
          target: null,
          flee: false,
          danger: 0,
          react: 0.25,
          wob: 0,
        },
      };
    });
    if (this.kind === 3)
      this.bird = {
        x: 0,
        z: 0,
        vx: 0,
        vz: 0,
        gx: 0,
        gz: 0,
        on: true,
        y: 0,
        vy: 0,
        leaving: false,
        hitT: 9,
        think: 1.2,
      };
  }
  get living() {
    let n = 0;
    for (const b of this.bodies) if (b.mode === 'ice') n++;
    return n;
  }

  update(dt: number) {
    const { ctx } = this;
    this.ice(dt);
    for (const b of this.bodies) this.control(b, dt);
    const h = dt / T.substeps;
    for (let s = 0; s < T.substeps; s++) {
      for (const b of this.bodies) if (b.mode === 'ice') this.move(b, h);
      this.collide();
    }
    if (this.bird) this.birdStep(this.bird, dt);
    for (const b of this.bodies)
      if (b.mode === 'ice') this.footing(b, dt);
      else this.water(b, dt);
    this.snowStep(dt);
    if (this.done) return;
    const alive = this.bodies.filter(b => b.mode === 'ice');
    if (alive.length <= 1) {
      if (this.endT < 0) this.endT = ctx.time;
      if (!alive.length || ctx.time - this.endT >= T.tie) this.conclude(alive);
    } else if (ctx.time > T.limit) this.conclude(alive);
  }
  private conclude(alive: Body[]) {
    this.done = true;
    const out = this.bodies.filter(b => b.mode !== 'ice').sort((a, b) => b.outAt - a.outAt),
      groups: Body[][] = alive.length ? [alive] : [];
    if (!alive.length) {
      const last = out[0]!.outAt;
      groups.push(out.filter(b => b.outAt > last - T.tie));
      out.splice(0, groups[0]!.length);
    }
    for (const b of out) {
      const g = groups[groups.length - 1]!;
      if (g !== groups[0] && Math.abs(g[0]!.outAt - b.outAt) < 1e-6) g.push(b);
      else groups.push([b]);
    }
    let place = 1;
    for (const g of groups) {
      for (const b of g) b.place = place;
      place += g.length;
    }
    for (const t of this.rink.tiles)
      if (t.state === 1) {
        t.state = 0;
        t.t = 0;
      }
    this.ctx.finish(groups.map(g => g.map(b => b.p.id)));
    this.show?.over(groups[0]!);
  }
  /* ---- ice ---- */
  private ice(dt: number) {
    const now = this.ctx.time;
    for (const t of this.rink.tiles) {
      if (t.state === 0) {
        if (!this.done && now >= t.dropAt) {
          t.state = 1;
          t.t = 0;
          this.show?.crack(t);
        }
      } else if (t.state === 1) {
        if ((t.t += dt) >= T.warn) {
          t.state = 2;
          t.t = 0;
          this.show?.sink(t);
        }
      } else if (t.state === 2 && (t.t += dt) >= T.sink) t.state = 3;
    }
  }
  /* ---- players ---- */
  private control(b: Body, dt: number) {
    const { ctx } = this,
      pad = ctx.pad(b.p.id),
      shot = ctx.shot(b.p.id);
    b.cool -= dt;
    b.stun -= dt;
    b.knock -= dt;
    b.buf -= dt;
    b.air -= dt;
    b.teeter -= dt;
    const m = Math.hypot(pad.x, pad.y);
    b.aiming = !this.done && pad.held && m > 0.18 && b.mode !== 'fall';
    if (b.aiming) {
      b.ax = b.hx = pad.x / m;
      b.az = b.hz = pad.y / m;
      b.pow = power(m);
    } else b.pow = 0;
    if (this.done || b.mode === 'fall') return;
    if (shot) {
      b.bx = shot.x;
      b.bz = shot.y;
      b.buf = b.stun > 0 ? b.stun + T.buffer : T.buffer;
    }
    if (b.buf <= 0 || b.cool > 0 || b.stun > 0) return;
    const s = Math.hypot(b.bx, b.bz);
    b.buf = 0;
    if (s < 0.05) return;
    const dx = b.bx / s,
      dz = b.bz / s,
      pow = power(s);
    b.hx = dx;
    b.hz = dz;
    if (b.mode === 'swim') {
      if (b.modeT < 1.1) return;
      b.cool = b.coolMax = T.snowCool;
      this.toss(b, dx, dz, pow);
      return;
    }
    const v = speedOf(pow);
    b.vx = b.vx * T.keep + dx * v;
    b.vz = b.vz * T.keep + dz * v;
    b.air = b.airMax = leapOf(pow);
    b.cool = b.coolMax = T.cooldown;
    b.knock = 0;
    b.off = 0;
    ctx.sfx('dash', { volume: 0.35 + pow * 0.45, rate: 1.25 - pow * 0.3 });
    ctx.tell(b.p.id, { cooldownMs: T.cooldown * 1000 });
    this.show?.dash(b, pow);
  }
  private move(b: Body, h: number) {
    let v = Math.hypot(b.vx, b.vz);
    if (v > T.maxSpeed) {
      b.vx *= T.maxSpeed / v;
      b.vz *= T.maxSpeed / v;
      v = T.maxSpeed;
    }
    if (v > 0) {
      const brake = this.done ? 14 : b.aiming && b.knock <= 0 && v < T.brakeBelow && b.air <= 0 ? T.brake : 0,
        n = Math.max(0, v * Math.exp(-(b.knock > 0 ? T.dragKnock : T.drag) * h) - (T.stop + brake) * h) / v;
      b.vx *= n;
      b.vz *= n;
    }
    const nx = b.x + b.vx * h,
      nz = b.z + b.vz * h;
    if (this.done && !this.rink.holds(nx, nz)) {
      b.vx = b.vz = 0;
      return;
    }
    if (v > 0 && v < this.lip && !this.rink.holds(nx, nz) && this.rink.holds(b.x, b.z) && !this.lands(b, v)) {
      if (v > 1.4) b.teeter = 0.55;
      b.vx = b.vz = 0;
      b.air = 0;
      return;
    }
    b.x = nx;
    b.z = nz;
  }
  private lands(b: Body, v: number) {
    if (b.air <= 0) return false;
    const d = flown(v, b.air) / v;
    return this.rink.holds(b.x + b.vx * d, b.z + b.vz * d);
  }
  /** Slides slower than this stop at the rim instead of going over. */
  private get lip() {
    return lerp(T.lip0 + T.lipFew * this.few, T.lip1, this.heat);
  }
  /** 0 at the start of a round, 1 when hits are at their hardest. */
  private get heat() {
    return clamp(this.ctx.time / T.bonusFull, 0, 1) ** 1.35;
  }
  /** 1 with two players, 0 with eight: small groups get a gentler start. */
  private get few() {
    return (8 - this.bodies.length) / 6;
  }
  private get grow() {
    return lerp(T.bonus0 - T.bonusFew * this.few, T.bonus1, this.heat) + (this.kind === 5 ? T.small : 0);
  }
  private collide() {
    const L = this.bodies;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]!;
      if (a.mode !== 'ice') continue;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]!;
        if (b.mode !== 'ice') continue;
        let nx = b.x - a.x,
          nz = b.z - a.z,
          d = Math.hypot(nx, nz);
        if (d >= T.body * 2) continue;
        if (d < 1e-4) {
          nx = 1;
          nz = 0;
          d = 1;
        }
        nx /= d;
        nz /= d;
        const push = (T.body * 2 - d) / 2;
        if (!this.nudge(a, -nx * push, -nz * push)) this.nudge(b, nx * push, nz * push);
        if (!this.nudge(b, nx * push, nz * push)) this.nudge(a, -nx * push, -nz * push);
        const va = a.vx * nx + a.vz * nz,
          vb = b.vx * nx + b.vz * nz,
          rel = va - vb;
        if (rel <= 0) continue;
        const pa = Math.max(0, va),
          pb = Math.max(0, -vb),
          share = (pa - pb) / (pa + pb + 1e-6),
          k = this.grow,
          jj = ((1 + T.bounce) * rel) / 2;
        const soft = 1 + Math.min(0, k),
          extra = Math.max(0, k),
          toB = jj * soft * (1 + extra * Math.max(0, share)) * (share < 0 ? T.recoil : 1),
          toA = jj * soft * (1 + extra * Math.max(0, -share)) * (share > 0 ? T.recoil : 1);
        a.vx -= nx * toA;
        a.vz -= nz * toA;
        b.vx += nx * toB;
        b.vz += nz * toB;
        if (rel < 1.1) continue;
        this.struck(a, toA, share < 0.4);
        this.struck(b, toB, share > -0.4);
        this.show?.hit(share >= 0 ? a : b, share >= 0 ? b : a, rel, a.x + nx * T.body, a.z + nz * T.body);
        const hard = rel > 6;
        this.ctx.sfx(hard ? 'bump_hard' : 'bump_soft', {
          volume: clamp(0.25 + rel / 14, 0.25, 1),
          rate: 1.12 - clamp(rel / 60, 0, 0.25),
        });
      }
    }
  }
  /** Pushes two touching figures apart, but never shoves a slow one over the rim. */
  private nudge(b: Body, x: number, z: number) {
    if (!this.rink.holds(b.x + x, b.z + z) && this.rink.holds(b.x, b.z)) return false;
    b.x += x;
    b.z += z;
    return true;
  }
  private struck(b: Body, force: number, victim: boolean) {
    if (!victim) {
      if (force > 5) this.ctx.tell(b.p.id, { buzz: 35 });
      return;
    }
    b.air = 0;
    b.knock = Math.max(b.knock, clamp(force / 14, 0, 0.7));
    if (force > T.stunFrom) b.stun = Math.max(b.stun, T.stun);
    this.ctx.tell(b.p.id, { buzz: Math.round(clamp(force * 14, 30, 180)) });
  }
  private footing(b: Body, dt: number) {
    const held = this.rink.holds(b.x, b.z);
    if (held) {
      b.sx = b.x;
      b.sz = b.z;
    }
    if (b.air > 0 || this.done || held) {
      b.off = 0;
      return;
    }
    if (Math.hypot(b.vx, b.vz) < this.lip && Math.hypot(b.sx - b.x, b.sz - b.z) < 0.4 && this.rink.holds(b.sx, b.sz)) {
      b.x = b.sx;
      b.z = b.sz;
      b.vx = b.vz = 0;
      b.teeter = 0.55;
      b.off = 0;
      return;
    }
    if ((b.off += dt) < T.coyote) return;
    b.mode = 'fall';
    b.modeT = 0;
    b.outAt = this.ctx.time;
    b.place = this.living + 1;
    b.vy = 2.3;
    b.aiming = false;
    b.pow = 0;
    b.buf = 0;
    const v = Math.hypot(b.vx, b.vz);
    if (v < 2.4) {
      let dx = v > 0.2 ? b.vx / v : 0,
        dz = v > 0.2 ? b.vz / v : 0;
      if (!dx && !dz) {
        const a = this.away(b, 1);
        dx = a.x;
        dz = a.z;
      }
      b.vx = dx * 2.4;
      b.vz = dz * 2.4;
    } else if (v > 7) {
      b.vx *= 7 / v;
      b.vz *= 7 / v;
    }
    this.show?.fall(b);
  }
  /** Unit vector away from nearby ice, or zero when there is none. */
  private away(b: Body, r: number) {
    let x = 0,
      z = 0;
    for (let k = 0; k < 10; k++) {
      const a = k * 0.6283,
        c = Math.cos(a),
        s = Math.sin(a);
      if (this.rink.holds(b.x + c * r, b.z + s * r)) {
        x -= c;
        z -= s;
      }
    }
    const m = Math.hypot(x, z);
    return m > 0.01 ? { x: x / m, z: z / m } : { x: 0, z: 0 };
  }
  private water(b: Body, dt: number) {
    b.modeT += dt;
    if (b.mode === 'fall') {
      b.vy -= 13 * dt;
      b.y += b.vy * dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      if (b.y < T.sea - 0.55) {
        b.mode = 'swim';
        b.modeT = 0;
        b.vx *= 0.35;
        b.vz *= 0.35;
        this.ctx.sfx('splash', { volume: 0.9, rate: 0.95 + (b.p.seat % 4) * 0.05 });
        this.ctx.tell(b.p.id, { mood: 'out', note: this.done ? '' : 'Throw snow', buzz: 220 });
        this.show?.splash(b);
      }
      return;
    }
    let fx = 0,
      fz = 0;
    const near = this.away(b, T.swimClear),
      far = this.away(b, T.swimClear + 0.75);
    if (near.x || near.z) {
      fx = near.x * 5;
      fz = near.z * 5;
    } else if (!far.x && !far.z && !this.done) {
      const dx = this.rink.focus.x - b.x,
        dz = this.rink.focus.z - b.z,
        d = Math.hypot(dx, dz) || 1;
      fx = (dx / d) * 2.4;
      fz = (dz / d) * 2.4;
    }
    for (const o of this.bodies)
      if (o !== b && o.mode === 'swim') {
        const dx = b.x - o.x,
          dz = b.z - o.z,
          d = Math.hypot(dx, dz);
        if (d < 1.35) {
          const k = (1.35 - d) * 9;
          fx += (dx / (d || 1)) * k + (d < 0.01 ? b.i - o.i : 0);
          fz += (dz / (d || 1)) * k;
        }
      }
    const dr = Math.exp(-2.2 * dt);
    b.vx = (b.vx + fx * dt) * dr;
    b.vz = (b.vz + fz * dt) * dr;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
  }
  /* ---- snow from the water ---- */
  private toss(b: Body, dx: number, dz: number, pow: number) {
    const s = this.snow.find(o => !o.on);
    if (!s) return;
    const range = lerp(T.snowMin, T.snowMax, pow);
    Object.assign(s, {
      on: true,
      x: b.x + dx * 0.5,
      z: b.z + dz * 0.5,
      y: 0.8,
      dx,
      dz,
      t: 0,
      dur: range / T.snowSpeed,
      from: b.i,
    });
    this.ctx.sfx('dash', { volume: 0.4, rate: 1.6 });
    this.ctx.tell(b.p.id, { cooldownMs: T.snowCool * 1000, note: 'Throw snow' });
    this.show?.thrown(b);
  }
  private snowStep(dt: number) {
    for (const s of this.snow) {
      if (!s.on) continue;
      s.t += dt;
      const u = s.t / s.dur;
      s.x += s.dx * T.snowSpeed * dt;
      s.z += s.dz * T.snowSpeed * dt;
      s.y = 0.75 * (1 - u) + 2.2 * u * (1 - u) * Math.min(1, s.dur);
      if (!this.done)
        for (const b of this.bodies)
          if (b.mode === 'ice' && Math.hypot(b.x - s.x, b.z - s.z) < T.body + 0.3) {
            const k = T.snowPush * (1 + this.grow * 0.4);
            b.vx += s.dx * k;
            b.vz += s.dz * k;
            b.knock = Math.max(b.knock, 0.15);
            s.on = false;
            this.ctx.sfx('bump_soft', { volume: 0.6, rate: 1.3 });
            this.ctx.tell(b.p.id, { buzz: 50 });
            this.show?.snowHit(s, b);
            break;
          }
      if (s.on && u >= 1) {
        s.on = false;
        this.show?.snowLand(s, this.rink.holds(s.x, s.z));
      }
    }
  }
  /* ---- round 3: the penguin ---- */
  private birdStep(g: Bird, dt: number) {
    const { rink } = this,
      r = this.ctx.random;
    g.hitT += dt;
    if (!g.on) return;
    if (g.vy !== 0 || g.y < 0) {
      g.vy -= 13 * dt;
      g.y += g.vy * dt;
      g.x += g.vx * dt;
      g.z += g.vz * dt;
      if (g.y < T.sea - 0.7) {
        g.on = false;
        this.ctx.sfx('splash', { rate: 0.8 });
        this.show?.birdDive();
      }
      return;
    }
    if (!rink.holds(g.x, g.z)) {
      g.vy = 3;
      const v = Math.hypot(g.vx, g.vz) || 1;
      g.vx *= 3 / v;
      g.vz *= 3 / v;
      return;
    }
    g.leaving = rink.count() <= T.lastTiles + 3;
    g.think -= dt;
    const near = Math.hypot(g.gx - g.x, g.gz - g.z) < 0.5;
    if (g.leaving) {
      const a = this.away({ x: g.x, z: g.z } as Body, 2.2);
      if (g.think < 0 || near) {
        g.think = 9;
        const ang = a.x || a.z ? Math.atan2(a.z, a.x) : r() * 6.28;
        g.gx = g.x + Math.cos(ang) * 9;
        g.gz = g.z + Math.sin(ang) * 9;
      }
    } else if (g.think < 0 || (near && this.ctx.time > 1.2) || !rink.solid(g.gx, g.gz)) {
      g.think = 5;
      for (let k = 0; k < 12; k++) {
        const t = rink.tiles[(r() * rink.tiles.length) | 0]!;
        g.gx = t.x;
        g.gz = t.z;
        if (t.state === 0 && rink.room(t.x, t.z) > 0.9 && Math.hypot(t.x - g.x, t.z - g.z) > 2) break;
        if (k === 11) {
          g.gx = rink.focus.x;
          g.gz = rink.focus.z;
        }
      }
    }
    if (this.ctx.time > 1.2 && !this.done) {
      const dx = g.gx - g.x,
        dz = g.gz - g.z,
        d = Math.hypot(dx, dz) || 1,
        k = 1 - Math.exp(-1.6 * dt);
      g.vx += ((dx / d) * T.penguinSpeed - g.vx) * k;
      g.vz += ((dz / d) * T.penguinSpeed - g.vz) * k;
    } else {
      g.vx *= 0.95;
      g.vz *= 0.95;
    }
    g.x += g.vx * dt;
    g.z += g.vz * dt;
    for (const b of this.bodies) {
      if (b.mode !== 'ice') continue;
      let nx = b.x - g.x,
        nz = b.z - g.z;
      const d = Math.hypot(nx, nz) || 1,
        min = T.body + T.penguin;
      if (d >= min) continue;
      nx /= d;
      nz /= d;
      b.x = g.x + nx * min;
      b.z = g.z + nz * min;
      const vn = b.vx * nx + b.vz * nz;
      if (this.done) {
        b.vx = b.vz = 0;
        continue;
      }
      const kick = T.penguinKick * (1 + this.grow * 0.6);
      g.vx += (nx * Math.min(0, vn)) / T.penguinMass;
      g.vz += (nz * Math.min(0, vn)) / T.penguinMass;
      b.vx += nx * (kick - vn);
      b.vz += nz * (kick - vn);
      g.hitT = 0;
      this.struck(b, kick * 0.75, true);
      this.ctx.sfx('bump_hard', { volume: 0.9, rate: 0.72 });
      this.show?.bird(b, b.x - nx * T.body, b.z - nz * T.body);
    }
  }

  /* ---- computer players ---- */
  /** Follows a dash along its straight line. `ok` is false when it would drop into the water before `upTo`. */
  private trace(b: Body, dx: number, dz: number, pow: number, upTo = 99) {
    const s = speedOf(pow),
      vx = b.vx * T.keep + dx * s,
      vz = b.vz * T.keep + dz * s,
      v = Math.hypot(vx, vz) || 1,
      ux = vx / v,
      uz = vz / v,
      stop = slide(v),
      e = this.end,
      to = Math.min(stop, upTo);
    e.ok = true;
    for (let d = Math.min(flown(v, leapOf(pow)), stop); d < to; d += 0.4)
      if (!this.rink.holds(b.x + ux * d, b.z + uz * d)) {
        e.ok = false;
        break;
      }
    e.x = b.x + ux * stop;
    e.z = b.z + uz * stop;
    e.tile = this.rink.at(e.x, e.z);
    if (upTo > stop && (!e.tile || e.tile.state > 1)) e.ok = false;
    return e;
  }
  private gauss() {
    return this.ctx.random() + this.ctx.random() + this.ctx.random() - 1.5;
  }
  private retreat(b: Body, gx: number, gz: number, flee: boolean) {
    const m = b.brain,
      r = this.ctx.random,
      a0 = r() * 6.28;
    let best = -1e9;
    m.target = null;
    m.flee = flee;
    m.pow = -1;
    for (let k = 0; k < 16; k++)
      for (let q = 0; q < 4; q++) {
        const a = a0 + k * 0.3927,
          dx = Math.cos(a),
          dz = Math.sin(a),
          pow = [0.05, 0.35, 0.65, 1][q]!,
          e = this.trace(b, dx, dz, pow);
        if (!e.ok) continue;
        let s =
          this.rink.room(e.x, e.z) * 1.5 -
          Math.hypot(e.x - gx, e.z - gz) * 0.3 -
          pow * 0.12 +
          r() * 0.3 -
          (e.tile!.state === 1 ? 2.2 : 0);
        if (this.bird?.on && Math.hypot(e.x - this.bird.x, e.z - this.bird.z) < 2) s -= 0.7;
        if (s > best) {
          best = s;
          m.x = dx;
          m.z = dz;
          m.pow = pow;
        }
      }
    if (m.pow < 0) {
      const dx = gx - b.x,
        dz = gz - b.z,
        d = Math.hypot(dx, dz) || 1;
      m.x = dx / d;
      m.z = dz / d;
      m.pow = 1;
    }
    m.aim = true;
    m.t = 0;
    m.dur = flee ? 0.12 + r() * 0.2 : 0.3 + r() * 0.5;
    m.wob = this.gauss() * 0.12;
  }
  private attack(b: Body) {
    const m = b.brain,
      per = PERSONA[b.p.seat % 8]!,
      r = this.ctx.random;
    let best = -0.35,
      found = false;
    for (const o of this.bodies) {
      if (o === b || o.mode !== 'ice') continue;
      const tx = o.x + o.vx * 0.35,
        tz = o.z + o.vz * 0.35,
        dx = tx - b.x,
        dz = tz - b.z,
        d = Math.hypot(dx, dz);
      if (d < 0.5 || d > 7.5) continue;
      const ux = dx / d,
        uz = dz / d,
        pow = clamp(0.3 + d / 8 + r() * 0.35, 0.35, 1),
        v = speedOf(pow);
      if (slide(v) < d - 0.9) continue;
      const reach = Math.max(0, d - 0.95);
      if (!this.trace(b, ux, uz, pow, reach).ok) continue;
      const miss = this.trace(b, ux, uz, pow).ok ? 0 : 1;
      let edge = 0.5;
      while (edge < 8 && this.rink.holds(tx + ux * edge, tz + uz * edge)) edge += 0.5;
      const send = slide(Math.max(0, v - reach * T.drag) * (1 + this.grow)) * 1.1,
        kill = clamp(send / edge, 0, 1.3);
      const s =
        kill * 1.3 - d * 0.1 - miss * per.care * (this.ctx.time < 15 ? 3 : 1.7) + r() * 0.55 + (per.nerve - 0.7) * 0.5;
      if (s > best) {
        best = s;
        found = true;
        m.target = o;
        m.x = ux;
        m.z = uz;
        m.pow = pow;
      }
    }
    if (!found) return false;
    m.aim = true;
    m.flee = false;
    m.t = 0;
    m.dur = 0.3 + r() * 0.75 * (1.3 - per.nerve * 0.5);
    m.wob = this.gauss() * 2 * per.err;
    return true;
  }
  bot(p: Player): BotMove {
    const b = this.bodies.find(o => o.p === p)!,
      m = b.brain,
      per = PERSONA[p.seat % 8]!,
      r = this.ctx.random,
      dt = 1 / 60;
    if (this.done || b.mode === 'fall') return NONE;
    if (b.mode === 'swim') return this.botSnow(b);
    const t = this.rink.at(b.x, b.z),
      slip = Math.hypot(b.vx, b.vz) > 1 && b.air <= 0 && !this.rink.holds(b.x + b.vx * 0.3, b.z + b.vz * 0.3),
      bad = !t || t.state > 0 || slip;
    m.danger = bad ? m.danger + dt : 0;
    if (!bad) m.react = 0.16 + r() * 0.3 * (1.4 - per.care);
    if (m.danger > m.react && !m.flee && b.cool < 0.12) {
      if (r() < 0.06) {
        m.flee = true;
        m.t = 0;
        m.dur = 0.5;
        m.aim = true;
      } else this.retreat(b, this.rink.focus.x, this.rink.focus.z, true);
    }
    if (!m.aim) {
      if ((m.t -= dt) > 0 || b.cool > 0) return NONE;
      const calm = this.rink.room(b.x, b.z);
      if (calm < 0.6 && r() < per.care) this.retreat(b, this.rink.focus.x, this.rink.focus.z, false);
      else if (r() < per.nerve + 0.25 && this.attack(b)) {
        /* aiming now */
      } else {
        let gx = this.rink.focus.x,
          gz = this.rink.focus.z;
        const o = this.nearest(b);
        if (o && r() < 0.6) {
          gx = (gx + o.x) / 2;
          gz = (gz + o.z) / 2;
        }
        if (Math.hypot(gx - b.x, gz - b.z) < 1.3 && calm > 0.8) {
          m.t = 0.2 + r() * 0.4;
          return NONE;
        }
        this.retreat(b, gx, gz, false);
      }
      return NONE;
    }
    m.t += dt;
    const o = m.target;
    if (o) {
      if (o.mode !== 'ice') {
        m.aim = false;
        m.t = 0.15 + r() * 0.3;
        return NONE;
      }
      const v = speedOf(m.pow),
        dx = o.x + o.vx * 0.3 - b.x,
        dz = o.z + o.vz * 0.3 - b.z,
        d = Math.hypot(dx, dz) || 1,
        tx = (dx / d) * v - b.vx * T.keep,
        tz = (dz / d) * v - b.vz * T.keep,
        q = Math.hypot(tx, tz) || 1,
        k = 1 - Math.exp(-7 * dt);
      m.x += (tx / q - m.x) * k;
      m.z += (tz / q - m.z) * k;
    }
    const w = m.wob + Math.sin(m.t * 7 + p.seat) * 0.05,
      l = Math.hypot(m.x, m.z) || 1,
      c = Math.cos(w),
      s = Math.sin(w),
      x = (m.x * c - m.z * s) / l,
      z = (m.x * s + m.z * c) / l,
      mag = 0.2 + m.pow * 0.79;
    if (m.t >= m.dur && b.cool <= 0.05 && b.stun <= 0) {
      if (o && r() < per.care && !this.trace(b, x, z, m.pow, Math.max(0, Math.hypot(o.x - b.x, o.z - b.z) - 0.9)).ok) {
        m.aim = false;
        m.t = 0.1;
        return NONE;
      }
      m.aim = false;
      m.flee = false;
      m.danger = 0;
      m.t = per.pace * (0.3 + r() * 1.1);
      return { held: false, shot: { x: x * mag, y: z * mag } };
    }
    const up = Math.max(0.2, mag * clamp(m.t / Math.max(0.1, m.dur * 0.8), 0.15, 1));
    return { held: true, x: x * up, y: z * up };
  }
  private nearest(b: Body) {
    let o: Body | null = null,
      d = 1e9;
    for (const q of this.bodies)
      if (q !== b && q.mode === 'ice') {
        const e = Math.hypot(q.x - b.x, q.z - b.z);
        if (e < d) {
          d = e;
          o = q;
        }
      }
    return o;
  }
  private botSnow(b: Body): BotMove {
    const m = b.brain,
      r = this.ctx.random,
      dt = 1 / 60;
    if (b.modeT < 1.3) {
      m.aim = false;
      m.t = 0.4 + r() * 1.6;
      return NONE;
    }
    if (!m.aim) {
      if ((m.t -= dt) > 0 || b.cool > 0) return NONE;
      const o = this.nearest(b);
      if (!o) return NONE;
      m.target = o;
      m.aim = true;
      m.t = 0;
      m.dur = 0.5 + r() * 0.8;
      m.wob = this.gauss() * 0.34;
      return NONE;
    }
    const o = m.target;
    m.t += dt;
    if (!o || o.mode !== 'ice') {
      m.aim = false;
      m.t = 0.3;
      return NONE;
    }
    const dx = o.x + o.vx * 0.4 - b.x,
      dz = o.z + o.vz * 0.4 - b.z,
      d = Math.hypot(dx, dz) || 1,
      a = Math.atan2(dz, dx) + m.wob,
      mag = 0.2 + clamp((d + 1.2 - T.snowMin) / (T.snowMax - T.snowMin), 0, 1) * 0.79,
      x = Math.cos(a) * mag,
      y = Math.sin(a) * mag;
    if (m.t >= m.dur) {
      m.aim = false;
      m.t = 0.4 + r() * 2.2;
      return { held: false, shot: { x, y } };
    }
    return { held: true, x, y };
  }
}
