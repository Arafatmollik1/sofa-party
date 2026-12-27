import type { PadState } from '../../shared/types';
import type { Power } from './tune';
/**
 * free: running about. reach: arms out, trying to grab. carry / held: one lifts the other overhead (`foe`). thrown: flying to (tx, tz).
 * down: flat on the mat. rope: leaning back in the ropes, about to be flung. climb: hopping onto the corner post. perch: on the post, aiming at (tx, tz).
 * leap: diving from the post to (tx, tz). outside: over the ropes, climbing back in. gone: out of the round.
 */
export type St =
  'free' | 'reach' | 'carry' | 'held' | 'thrown' | 'down' | 'rope' | 'climb' | 'perch' | 'leap' | 'outside' | 'gone';
export interface Body {
  readonly i: number;
  st: St;
  t: number;
  dur: number; // seconds left in this state, and how long it started with
  x: number;
  y: number;
  z: number;
  px: number;
  py: number;
  pz: number; // now, and one step ago for smooth drawing. y 0 is the mat, T.floor is the hall floor
  vx: number;
  vz: number;
  kx: number;
  kz: number; // own movement, and being knocked
  hx: number;
  hz: number; // heading
  life: number;
  fast: number;
  hops: number; // seconds of rope speed left, and ropes bounced off in a row
  foe: number; // carry: who I hold. held / thrown: who did it. otherwise -1
  cd: number;
  swing: number;
  combo: number; // smack: wait, seconds the arm is still dangerous, 0..2 position in the 1-2-3
  stag: number;
  safe: number; // staggered, and cannot be hurt after getting up
  power: Power | null;
  powerT: number;
  swings: number; // `swings` is chair hits left
  tx: number;
  tz: number;
  corner: number; // landing spot, corner index
  side: number;
  depth: number; // rope being leaned on, and how far it is stretched
  out: number; // 0 while still in, else the step number of going out
}
/** Corner k: x = k & 1 ? hw : -hw, z = k & 2 ? hd : -hd. Side: 0 back (-z), 1 right (+x), 2 front (+z), 3 left (-x). */
export interface Drop {
  readonly i: number;
  on: boolean;
  kind: Power;
  x: number;
  z: number;
  fall: number;
  left: number;
}
/** Things worth showing or hearing. The rules never depend on them. */
export interface Events {
  smack(i: number, chair: boolean): void; // swings, hit or not
  hit(i: number, by: number, dmg: number, big: boolean): void; // big: knocked down
  reach(i: number): void;
  grab(i: number, who: number): void;
  escape(i: number, from: number): void;
  toss(i: number, who: number, out: boolean): void; // i throws who; out: it goes over the ropes
  slam(i: number, by: number): void; // thrown i lands inside the ring
  splat(i: number, by: number): void; // thrown i lands outside but may climb back
  back(i: number): void; // back in the ring
  rope(i: number, side: number, hops: number): void; // leans into a rope
  fling(i: number, side: number, hops: number): void; // shot out of it
  tackle(i: number, by: number, hops: number): void; // i is run over by somebody with rope speed
  climb(i: number, corner: number): void;
  leap(i: number): void;
  land(i: number, hits: number): void;
  fall(i: number, by: number): void; // smacked off the post
  low(i: number): void; // life just went to T.low or under
  gone(i: number, by: number, how: 'life' | 'over', left: number): void; // by is -1 when simply too tired; left: wrestlers still in
  drop(k: number, first: boolean): void;
  take(i: number, kind: Power): void;
  fade(i: number): void;
  second(left: number): void;
  tired(): void;
  end(): void;
}
export interface Input {
  pad(i: number): PadState;
  tap(i: number): boolean;
  random(): number;
}
/** What sim.ts exports: `class Sim implements SimApi`, constructed as new Sim(count, io, ev). */
export interface SimApi {
  readonly p: Body[];
  readonly drops: Drop[];
  n: number;
  t: number;
  over: boolean;
  tiring: boolean;
  readonly left: number;
  readonly alive: number; // seconds on the clock, wrestlers still in
  step(dt: number): void;
  order(): number[][]; // best first, ties together
}
/** What set.ts returns from buildSet(scene, round). */
export interface RingSet {
  pull(side: number, u: number, depth: number): void; // each frame somebody leans on a rope; u is the world x (sides 0, 2) or z (sides 1, 3)
  twang(side: number, u: number, depth: number): void; // let go: the rope swings and settles
  seat(k: number): { x: number; y: number; z: number; ry: number }; // ringside seat for the k-th wrestler who is out (0..7), in view of the camera
  cheer(v: number): void; // 0 calm, 1 everybody jumping; fades by itself
  move(t: number, dt: number): void;
}
