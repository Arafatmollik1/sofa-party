import type * as THREE from 'three';
import type { Figure } from '../tv/kit/figure';
import type { Fx } from '../tv/kit/fx';
import type { Hud } from '../tv/kit/hud';

/** aim: drag and release. halves: hold left / right side. steer: drag to move plus one action button; `r` stays true while the button is held. */
export type PadKind = 'aim' | 'halves' | 'steer';
export type Phase = 'intro' | 'count' | 'play' | 'over';

export interface PadState {
  x: number;
  y: number; // aim or move vector, length 0..1. x right, y DOWN the TV screen (towards the viewer)
  held: boolean; // finger is down on the drag area
  l: boolean;
  r: boolean; // halves; with steer, r is the button being held
}
export interface BotMove extends Partial<PadState> {
  tap?: boolean;
  shot?: { x: number; y: number };
}

export interface Player {
  readonly id: string;
  readonly seat: number;
  readonly name: string;
  readonly face: number;
  readonly color: number;
  readonly css: string;
  readonly bot: boolean;
  away: boolean; // phone gone: the shell plays for them through bot()
}

/**
 * Sounds are files in `public/audio/<name>.mp3`. The names listed here are the built-in set.
 * A game that brings its own freely licensed sound puts it in `public/audio/free/` and plays it as `free/<name>`.
 */
export type FreeSound = `free/${string}`;
export type SfxName =
  | FreeSound
  | 'ui_move'
  | 'ui_pick'
  | 'join'
  | 'leave'
  | 'count_tick'
  | 'count_go'
  | 'win_fanfare'
  | 'points_tick'
  | 'dash'
  | 'bump_soft'
  | 'bump_hard'
  | 'ice_crack'
  | 'splash'
  | 'charge'
  | 'boost'
  | 'pickup'
  | 'shoot'
  | 'hit'
  | 'rock_break'
  | 'smack'
  | 'slam'
  | 'rope'
  | 'bell'
  | 'chair'
  | 'crown_grab'
  | 'crown_drop'
  | 'stun'
  | 'respawn'
  | 'crowd_cheer'
  | 'crowd_ooh';
export type VoiceName =
  | FreeSound
  | 'v_three'
  | 'v_two'
  | 'v_one'
  | 'v_go'
  | 'v_ten'
  | 'v_winner'
  | 'v_draw'
  | 'v_final'
  | 'v_welcome'
  | 'v_bumper_ice'
  | 'v_rock_shootout'
  | 'v_ring_rumble'
  | 'v_steal_the_crown'
  | 'v_crown_stolen'
  | 'v_and_out';
export type MusicName = FreeSound | 'music_lobby' | 'music_ice' | 'music_rocks' | 'music_crown' | 'music_ring';

/** Message to one phone. `out` greys the pad, `cooldownMs` sweeps the action button, `buzz` vibrates Android phones. */
export interface Tell {
  note?: string;
  mood?: 'play' | 'out' | 'win';
  cooldownMs?: number;
  buzz?: number;
}

export interface GameContext {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly players: readonly Player[];
  readonly round: number;
  readonly rounds: number; // round is 1-based
  readonly phase: Phase;
  readonly time: number; // seconds of play, frozen while paused
  readonly quiet: boolean; // true while fast-forwarding in tests
  pad(id: string): PadState;
  tap(id: string): boolean; // true once per action press
  shot(id: string): { x: number; y: number } | null; // once per release of an aim drag
  random(): number; // use this, never Math.random, for anything that affects play
  figure(p: Player): Figure; // added to the scene and updated for you
  fx: Fx;
  hud: Hud;
  sfx(name: SfxName, o?: { volume?: number; rate?: number }): void;
  loop(name: SfxName): { set(volume: number, rate: number): void; stop(): void };
  say(name: VoiceName): void;
  tell(id: string, t: Tell): void;
  /** Ends the round. Best first; players in the same inner array tie. Every player exactly once. */
  finish(order: string[][]): void;
}

export interface Game {
  update(dt: number): void; // fixed 1/60 s, during 'play' and 'over'
  render(dt: number): void; // every frame in every phase: camera, cosmetics
  bot(p: Player): BotMove; // called 60 times a second for computer players
  dispose?(): void; // only for things outside ctx.scene
}

export interface GameDef {
  id: string;
  title: string;
  blurb: string;
  min: number;
  max: number;
  rounds: number;
  pad: PadKind;
  howTo: [string, string, string];
  padText: { main: string; action?: string }; // e.g. main "Drag, aim, let go"; action "Dash"
  music: MusicName;
  /** Announcer line with the game's name, played before round 1. Leave out when there is none. */
  voice?: VoiceName;
  create(ctx: GameContext): Game;
}

/* ---- wire ---- */
export interface SeatInfo {
  id: string;
  seat: number;
  name: string;
  face: number;
  connected: boolean;
  wins: number;
  rtt: number;
}
export type Screen = 'lobby' | 'intro' | 'play' | 'scores' | 'podium';
export interface ShellState {
  screen: Screen;
  paused: boolean;
  bots: number;
  game: string;
  games: {
    id: string;
    title: string;
    blurb: string;
    min: number;
    max: number;
    pad: PadKind;
    padText: { main: string; action?: string };
  }[];
  roster: string[];
  line: string;
  turn?: number; // turn changes with every round
  table?: { id: string; name: string; seat: number; points: number; gain: number }[];
}
export interface MatchRecord {
  id: string;
  game: string;
  startedAt: number;
  endedAt: number;
  results: { playerId: string | null; name: string; bot: boolean; place: number; points: number }[];
}
export interface InputMsg {
  t: 'i';
  e: number;
  n: number;
  x: number;
  y: number;
  h: 0 | 1;
  l: 0 | 1;
  r: 0 | 1;
  a: number;
  s: number;
  sx: number;
  sy: number;
}
export type LeaderCmd = 'pick' | 'start' | 'bots' | 'pause' | 'resume' | 'quit' | 'next' | 'kick' | 'update' | 'later';
/** A newer version. `ready`: downloaded, a restart installs it. `app`: only by downloading the whole app again. */
export interface UpdateOffer {
  kind: 'ready' | 'app';
  version: string;
  note: string;
  /** The download page has been opened on the computer. */
  opened?: boolean;
}
