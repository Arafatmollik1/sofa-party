import * as THREE from 'three';
import type { Game, GameContext, GameDef, Phase, Player, Tell } from '../shared/types';
import { Figure } from './kit/figure';
import { Fx } from './kit/fx';
import { Hud } from './kit/hud';
import { sound } from './kit/audio';
import { rng } from './kit/math';
import { disposeScene, type Stage } from './kit/stage';
import type { Inputs } from './inputs';
export const STEP = 1 / 60;
const LONGEST = 300;
export interface RoundOptions {
  stage: Stage;
  def: GameDef;
  players: Player[];
  round: number;
  rounds: number;
  inputs: Inputs;
  seed: number;
  ui: HTMLElement;
  quiet?: boolean;
  tell(id: string, t: Tell): void;
}
/** Runs one round of one game. */
export class Round {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  phase: Phase = 'intro';
  time = 0;
  order: string[][] | null = null;
  errors = 0;
  private broken = 0;
  readonly hud: Hud;
  private fx: Fx;
  private game: Game;
  private figs: Figure[] = [];
  private loops: { stop(): void }[] = [];
  private base = new THREE.Vector3();
  constructor(private o: RoundOptions) {
    const { stage, def, players, inputs } = o,
      quiet = !!o.quiet,
      self = this;
    this.camera = stage.camera();
    this.fx = new Fx(this.scene);
    this.fx.quiet = quiet;
    this.hud = new Hud(o.ui, players);
    this.hud.quiet = quiet;
    const random = rng(o.seed);
    const ctx: GameContext = {
      scene: this.scene,
      camera: this.camera,
      players,
      round: o.round,
      rounds: o.rounds,
      fx: this.fx,
      hud: this.hud,
      quiet,
      random,
      get phase() {
        return self.phase;
      },
      get time() {
        return self.time;
      },
      pad: id => inputs.pad(id),
      tap: id => inputs.tap(id),
      shot: id => inputs.shot(id),
      figure: p => {
        const f = new Figure(p.seat, p.face);
        this.figs.push(f);
        this.scene.add(f.group);
        return f;
      },
      sfx: (n, v) => {
        if (!quiet) sound.sfx(n, v);
      },
      say: n => {
        if (!quiet) sound.say(n);
      },
      loop: n => {
        const l = quiet ? { set() {}, stop() {} } : sound.loop(n);
        this.loops.push(l);
        return l;
      },
      tell: (id, t) => {
        if (!quiet && !players.find(p => p.id === id)?.bot) o.tell(id, t);
      },
      finish: order => {
        if (this.order) return;
        const left = new Set(players.map(p => p.id)),
          out: string[][] = [];
        for (const g of order) {
          const k = g.filter(id => left.delete(id));
          if (k.length) out.push(k);
        }
        if (left.size) {
          console.error(`${def.id}: finish() missed ${left.size} player(s)`);
          this.errors++;
          out.push([...left]);
        }
        this.order = out;
        this.phase = 'over';
      },
    };
    this.game = def.create(ctx);
    inputs.clearPresses();
  }
  begin() {
    this.phase = 'play';
    this.o.inputs.clearPresses();
  }
  step(now: number) {
    if (this.phase !== 'play' && this.phase !== 'over') return;
    for (const p of this.o.players)
      if (p.bot || p.away) {
        try {
          this.o.inputs.bot(p.id, this.game.bot(p));
        } catch (e) {
          if (!this.errors++) console.error(e);
        }
      } else this.o.inputs.release(p.id, now, 400);
    if (this.phase === 'play') this.time += STEP;
    try {
      this.game.update(STEP);
      this.broken = 0;
    } catch (e) {
      if (this.o.quiet) throw e;
      if (!this.errors++) console.error(e);
      if (++this.broken > 180) this.end();
    }
    if (this.time > LONGEST && !this.o.quiet) this.end();
  }
  /** Everyone ties. For a game that hangs or keeps failing, so the match still reaches the podium. */
  end() {
    if (this.order) return;
    this.order = [this.o.players.map(p => p.id)];
    this.phase = 'over';
  }
  frame(dt: number) {
    this.game.render(dt);
    for (const f of this.figs) f.update(dt);
    const s = this.fx.update(dt),
      c = this.camera;
    this.base.copy(c.position);
    c.translateX(s.x);
    c.translateY(s.y);
    this.o.stage.renderer.render(this.scene, c);
    c.position.copy(this.base);
  }
  dispose() {
    for (const l of this.loops) l.stop();
    try {
      this.game.dispose?.();
    } catch (e) {
      console.error(e);
    }
    this.hud.dispose();
    this.o.stage.release(this.camera);
    disposeScene(this.scene);
  }
}
const PRIZE = [10, 7, 5, 4, 3, 2, 1, 0];
/** Points by place. Tied players all get the better place. */
export function award(order: string[][]) {
  const r = new Map<string, { place: number; points: number }>();
  let i = 0;
  for (const g of order) {
    for (const id of g) r.set(id, { place: i + 1, points: PRIZE[i] ?? 0 });
    i += g.length;
  }
  return r;
}
