import type { Game, GameContext, GameDef, Player } from '../../shared/types';
import type { Events } from './api';
import { Bots } from './bots';
import { Sim } from './sim';
import { View } from './view';

/** Passes events on once the view exists; stays silent while tests fast-forward. */
function relay(get: () => View | null): Events {
  return {
    smack: (i, c) => get()?.smack(i, c),
    hit: (i, by, d, big) => get()?.hit(i, by, d, big),
    reach: i => get()?.reach(i),
    grab: (i, w) => get()?.grab(i, w),
    escape: (i, f) => get()?.escape(i, f),
    toss: (i, w, o) => get()?.toss(i, w, o),
    slam: (i, by) => get()?.slam(i, by),
    splat: i => get()?.splat(i),
    back: i => get()?.back(i),
    rope: (i, s, h) => get()?.rope(i, s, h),
    fling: (i, s, h) => get()?.fling(i, s, h),
    tackle: (i, by, h) => get()?.tackle(i, by, h),
    climb: i => get()?.climb(i),
    leap: i => get()?.leap(i),
    land: (i, h) => get()?.land(i, h),
    fall: i => get()?.fall(i),
    low: i => get()?.low(i),
    gone: (i, by, how, left) => get()?.gone(i, by, how, left),
    drop: (k, first) => get()?.drop(k, first),
    take: (i, kind) => get()?.take(i, kind),
    fade: i => get()?.fade(i),
    second: s => get()?.second(s),
    tired: () => get()?.tired(),
    end: () => get()?.end(),
  };
}
function create(ctx: GameContext): Game {
  let view: View | null = null,
    told = false;
  const P = ctx.players,
    at = new Map(P.map((p, i) => [p.id, i]));
  const sim = new Sim(
      P.length,
      { pad: i => ctx.pad(P[i]!.id), tap: i => ctx.tap(P[i]!.id), random: () => ctx.random() },
      relay(() => view),
    ),
    bots = new Bots(
      sim,
      P.map(p => p.seat),
      () => ctx.random(),
    );
  if (!ctx.quiet) view = new View(ctx, sim);
  return {
    update(dt) {
      sim.step(dt);
      view?.tick();
      if (sim.over && !told) {
        told = true;
        ctx.finish(sim.order().map(g => g.map(i => P[i]!.id)));
      }
    },
    render(dt) {
      view?.frame(dt);
    },
    bot: (p: Player) => bots.move(at.get(p.id)!),
  };
}
const def: GameDef = {
  id: 'ring-rumble',
  title: 'Ring Rumble',
  blurb: 'Smack, throw and bounce. Last one standing wins.',
  min: 2,
  max: 8,
  rounds: 3,
  pad: 'steer',
  howTo: [
    'Drag on the left to run. Run into the ropes for speed, or into a corner to climb it.',
    'Tap Smack to hit. Hold it to grab, let go to throw.',
    'Red life bar? One throw over the ropes and you are out.',
  ],
  padText: { main: 'Drag to run', action: 'Smack' },
  music: 'music_ring',
  voice: 'v_ring_rumble',
  create,
};
export default def;
