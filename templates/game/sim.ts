import type { BotMove, PadState } from '../../src/shared/types';

/** Every number worth tuning lives here, so the feel can be changed without reading the rules. Metres and seconds. */
export const T = {
  time: 40, // the hard limit: a round always ends when the clock runs out
  last: 10, // seconds left when the clock starts to tick out loud
  radius: 6, // of the round board
  body: 0.6, // of a player
  figure: 1.25, // size of the toy figure, big enough to read from the sofa
  run: 5,
  dashSpeed: 13,
  dashTime: 0.22,
  dashCd: 1.6,
  buffer: 0.15, // a press this long before the cooldown ends still counts, which feels fair on a phone
  stun: 0.7,
  knock: 9, // how fast a rammed player is shoved away
  knockFade: 6,
  reach: 1, // how close counts as picking a star up
  starWait: 0.6, // seconds before a taken star comes back somewhere else
  stars: 2, // stars on the board, plus `starsEach` for every player
  starsEach: 0.4,
  botQuick: 0.3, // seconds between a bot's decisions, for the quickest and the slowest seat
  botSlow: 0.5,
  botAim: 0.5, // radians a bot may be off
  botDream: 0.12, // how often a bot wanders off instead of going for a star
  botRam: 3, // how close somebody must be before a bot dashes at them
};

/**
 * One player. (hx, hz) is the heading, (kx, kz) the speed from being rammed.
 * cd, dash, stun and want count down in seconds: dash cooldown, dash, stun, and a press that is still remembered.
 */
const body = (x: number, z: number) => {
  const r = Math.hypot(x, z);
  return { x, z, hx: -x / r, hz: -z / r, kx: 0, kz: 0, stars: 0, cd: 0, dash: 0, stun: 0, want: 0 };
};
export type Body = ReturnType<typeof body>;
/** While `wait` is above 0 the star has been taken and is not back on the board yet. */
export type Star = { x: number; z: number; wait: number };
export type Input = { pad(i: number): PadState; tap(i: number): boolean; random(): number };
/** Things worth showing or hearing. The rules never depend on who listens, so tests can run without a picture. */
export interface Events {
  dash(i: number): void;
  take(i: number, star: number): void; // called while the star is still where it was
  ram(i: number, who: number, stole: boolean): void;
  end(): void;
}

/** The rules. No drawing and no Math.random in here: the same seed and the same presses always replay the same round. */
export class Sim {
  readonly p: Body[];
  readonly stars: Star[];
  t = 0;
  over = false;
  constructor(
    n: number,
    private io: Input,
    private ev: Events,
  ) {
    // Everybody starts on a circle, facing the middle, so no seat is closer to anything.
    this.p = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return body(Math.sin(a) * T.radius * 0.62, Math.cos(a) * T.radius * 0.62);
    });
    const count = Math.round(T.stars + n * T.starsEach);
    this.stars = Array.from({ length: count }, (_, k) => this.drop({ x: 0, z: 0, wait: 0 }, 0.4 + k * 0.25));
  }
  private drop(s: Star, wait: number) {
    const a = this.io.random() * Math.PI * 2;
    const r = Math.sqrt(this.io.random()) * (T.radius - 1.2);
    s.x = Math.sin(a) * r;
    s.z = Math.cos(a) * r;
    s.wait = wait;
    return s;
  }
  /** One fixed step of 1/60 s. */
  step(dt: number) {
    if (this.over) return; // the result stands; the view keeps the ending alive
    const { p, io, ev } = this;
    const fade = Math.exp(-T.knockFade * dt);
    for (let i = 0; i < p.length; i++) {
      const b = p[i]!;
      const pad = io.pad(i);
      const m = Math.hypot(pad.x, pad.y);
      // Read the press on every step, also while stunned. A press nobody reads would fire later, at the wrong moment.
      if (io.tap(i)) b.want = T.buffer;
      b.want -= dt;
      b.cd -= dt;
      b.stun -= dt;
      b.dash -= dt;
      if (b.stun <= 0 && b.want > 0 && b.cd <= 0) {
        b.want = 0;
        b.cd = T.dashCd;
        b.dash = T.dashTime;
        ev.dash(i);
      }
      // pad.y points down the TV screen. That is +Z, because the camera looks from +Z.
      if (b.stun <= 0 && b.dash <= 0 && m > 0.1) {
        b.hx = pad.x / m;
        b.hz = pad.y / m;
      }
      const v = b.stun > 0 ? 0 : b.dash > 0 ? T.dashSpeed : m > 0.1 ? m * T.run : 0;
      b.x += (b.hx * v + b.kx) * dt;
      b.z += (b.hz * v + b.kz) * dt;
      b.kx *= fade;
      b.kz *= fade;
      const out = Math.hypot(b.x, b.z) / (T.radius - T.body);
      if (out > 1) {
        b.x /= out;
        b.z /= out;
      }
    }
    for (let i = 0; i < p.length; i++)
      for (let j = i + 1; j < p.length; j++) {
        const a = p[i]!;
        const b = p[j]!;
        const d = Math.hypot(b.x - a.x, b.z - a.z) || 0.001;
        if (d >= T.body * 2) continue;
        const nx = (b.x - a.x) / d;
        const nz = (b.z - a.z) / d;
        const push = T.body - d / 2;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
        // A dash only counts against somebody who is not dashing or stunned, so two dashers just bounce.
        if (a.dash > 0 && b.dash <= 0 && b.stun <= 0) this.ram(i, j, nx, nz);
        else if (b.dash > 0 && a.dash <= 0 && a.stun <= 0) this.ram(j, i, -nx, -nz);
      }
    for (let k = 0; k < this.stars.length; k++) {
      const s = this.stars[k]!;
      if ((s.wait -= dt) > 0) continue;
      // The nearest player takes it, so a low seat number is never an advantage.
      let who = -1;
      let near = T.reach;
      for (let i = 0; i < p.length; i++) {
        const d = Math.hypot(p[i]!.x - s.x, p[i]!.z - s.z);
        if (d < near && p[i]!.stun <= 0) {
          near = d;
          who = i;
        }
      }
      if (who < 0) continue;
      p[who]!.stars++;
      ev.take(who, k);
      this.drop(s, T.starWait);
    }
    if ((this.t += dt) >= T.time) {
      this.over = true;
      ev.end();
    }
  }
  private ram(i: number, who: number, nx: number, nz: number) {
    const a = this.p[i]!;
    const b = this.p[who]!;
    const stole = b.stars > 0;
    a.dash = 0;
    a.stars += +stole;
    b.stars -= +stole;
    b.stun = T.stun;
    b.kx = nx * T.knock;
    b.kz = nz * T.knock;
    this.ev.ram(i, who, stole);
  }
  /** Best first. Players with the same number of stars share a place. */
  order(): number[][] {
    const by = new Map<number, number[]>();
    this.p.forEach((b, i) => by.set(b.stars, [...(by.get(b.stars) ?? []), i]));
    return [...by.keys()].sort((a, b) => b - a).map(k => by.get(k)!);
  }
}

/**
 * Computer players. They should be fun to play against, not perfect: they decide late, aim a little off,
 * daydream, and differ by seat. They also play for anybody whose phone drops, so every seat has one.
 */
export class Bots {
  private m: { think: number; x: number; z: number; off: number }[];
  constructor(
    private sim: Sim,
    private seats: number[],
    private random: () => number, // the round's random numbers, because what a bot does changes who wins
  ) {
    this.m = seats.map(() => ({ think: random() * 0.5, x: 0, z: 0, off: 0 }));
  }
  /** Called 60 times a second, just before each step. */
  move(i: number): BotMove {
    const { sim, random } = this;
    const me = sim.p[i]!;
    const m = this.m[i]!;
    // Personality, 0 to 1 and different for every seat. Hasty ones decide fast but aim worse and daydream more.
    const hasty = ((this.seats[i]! * 3) % 8) / 7;
    const bold = ((this.seats[i]! * 5 + 2) % 8) / 7;
    if ((m.think -= 1 / 60) <= 0) {
      m.think = (T.botSlow + (T.botQuick - T.botSlow) * hasty) * (0.7 + random() * 0.6);
      m.off = (random() * 2 - 1) * T.botAim * (0.2 + hasty * 1.6);
      // Go for the star that looks nearest, judging distances badly. Now and then just wander somewhere.
      let best = random() < T.botDream * (0.2 + hasty * 1.6) ? 0 : 1e9;
      m.x = (random() * 2 - 1) * T.radius * 0.6;
      m.z = (random() * 2 - 1) * T.radius * 0.6;
      for (const s of sim.stars) {
        const d = Math.hypot(s.x - me.x, s.z - me.z) * (1 + (random() - 0.5) * (0.2 + hasty));
        if (s.wait > 0 || d >= best) continue;
        best = d;
        m.x = s.x;
        m.z = s.z;
      }
    }
    const d = Math.hypot(m.x - me.x, m.z - me.z);
    const a = Math.atan2(m.z - me.z, m.x - me.x) + m.off * Math.min(1, d / 3); // the aim gets better close up
    let tap = false;
    for (const o of sim.p) {
      const ahead = (o.x - me.x) * me.hx + (o.z - me.z) * me.hz;
      const od = Math.hypot(o.x - me.x, o.z - me.z);
      // Somebody with stars, close and straight ahead: bold seats go for it at once, shy ones often let it pass.
      if (o !== me && me.cd <= 0 && o.stars > 0 && od < T.botRam && ahead > od * 0.85)
        tap ||= random() < 0.06 + bold * 0.03;
    }
    return d < 0.3 ? { tap } : { x: Math.cos(a), y: Math.sin(a), tap };
  }
}
