/** Every number worth tuning. Units are metres of toy world and seconds. One heart is 2 life. */
export type Gun = 'pistol' | 'rapid' | 'triple' | 'big' | 'bounce';
export type Bonus = Exclude<Gun, 'pistol'> | 'heart';
export interface GunSpec {
  wait: number;
  dmg: number;
  speed: number;
  r: number;
  ammo: number;
  shots: number;
  fan: number;
  hops: number;
  kick: number;
}
/** The bonus guns are easier to hit with, not much stronger, and all of them run out. */
export const GUNS: Record<Gun, GunSpec> = {
  pistol: { wait: 0.42, dmg: 2, speed: 12.5, r: 0.17, ammo: Infinity, shots: 1, fan: 0, hops: 0, kick: 0.8 },
  rapid: { wait: 0.17, dmg: 1, speed: 14, r: 0.14, ammo: 26, shots: 1, fan: 0, hops: 0, kick: 0.4 },
  triple: { wait: 0.55, dmg: 1, speed: 12.5, r: 0.17, ammo: 11, shots: 3, fan: 0.2, hops: 0, kick: 1.6 },
  big: { wait: 0.65, dmg: 3, speed: 10.5, r: 0.36, ammo: 8, shots: 1, fan: 0, hops: 0, kick: 2.6 },
  bounce: { wait: 0.42, dmg: 2, speed: 12.5, r: 0.2, ammo: 14, shots: 1, fan: 0, hops: 3, kick: 0.8 },
};
export const T = {
  time: 90,
  last: 10,
  extra: 15, // a tie for first place gets up to `extra` seconds more: the next knockout decides
  life: 6,
  hw: 10,
  hd: 6,
  radius: 0.52,
  figure: 1.2,
  run: 5.3,
  shootSlow: 0.78,
  accel: 0.12,
  stop: 0.07,
  turnOnly: 0.28,
  buffer: 0.16,
  range: 11,
  knock: 1.6,
  knockFade: 8.5,
  respawn: 2,
  shield: 1.6,
  gunTime: 12,
  // Aim help in radians. The leader gets less and whoever is behind gets more, so nobody runs away with it.
  cone: 0.45,
  help: 0.24,
  helpStep: 0.035,
  helpMin: 0.12,
  helpMax: 0.36,
  helpBot: 0.07,
  first: 15,
  every: 7,
  everyLate: 5,
  late: 30,
  bonusFall: 1,
  bonusLife: 13,
  reach: 0.98,
  rockLife: 12,
  rockBack: 4.5,
  rockFall: 1,
  rockPush: 0.012,
  bannerGap: 5,
  camDist: 21.7,
  camPitch: 53,
};
/** `rocks` are [radius, speed] and can be shot to pieces. `fixed` are [x, z, radius] and stay for good. */
export interface Arena {
  rocks: [number, number][];
  fixed: [number, number, number][];
  orbit: boolean;
}
export const ARENAS: Arena[] = [
  {
    orbit: false,
    fixed: [],
    rocks: [
      [1.15, 0.8],
      [1.05, 0.95],
      [0.95, 1.1],
      [0.9, 1],
      [0.8, 1.35],
      [0.75, 1.5],
    ],
  },
  {
    orbit: false,
    fixed: [
      [0, 0, 1.3],
      [-4.6, -2.3, 1],
      [4.6, 2.3, 1],
      [-4.6, 2.6, 0.8],
      [4.6, -2.6, 0.8],
    ],
    rocks: [
      [0.85, 1.2],
      [0.8, 1.4],
      [0.75, 1.6],
    ],
  },
  {
    orbit: true,
    fixed: [[0, 0, 1.15]],
    rocks: [
      [1, 1.5],
      [0.8, 1.5],
      [0.95, 1.5],
      [0.75, 1.5],
      [1, 1.5],
      [0.8, 1.5],
    ],
  },
];
