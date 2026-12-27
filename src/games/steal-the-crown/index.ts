import type { Game, GameContext, GameDef, Player } from '../../shared/types';
import { ARENAS } from './arenas';
import { Bots } from './bots';
import { Sim, type Events } from './sim';
import { View } from './view';

const nothing = () => {};
/** Passes events on once the view exists; stays silent while tests fast-forward. */
function relay(get: () => View | null): Events {
  return {
    dash: i => get()?.dash(i),
    steal: (i, f) => get()?.steal(i, f),
    grab: i => get()?.grab(i),
    bump: (i, j, s) => get()?.bump(i, j, s),
    parry: (i, j) => get()?.parry(i, j),
    clang: (i, j) => get()?.clang(i, j),
    arm: i => get()?.arm(i),
    splash: i => get()?.splash(i),
    back: i => get()?.back(i),
    drop: () => get()?.drop(),
    hop: () => get()?.hop(),
    smash: c => get()?.smash(c),
    crate: c => get()?.crate(c),
    door: (i, a, b) => get()?.door(i, a, b),
    lead: (i, f) => get()?.lead(i, f),
    second: s => get()?.second(s),
    end: () => get()?.end(),
  };
}
function create(ctx: GameContext): Game {
  let view: View | null = null;
  const P = ctx.players,
    at = new Map(P.map((p, i) => [p.id, i])),
    arena = ARENAS[(ctx.round - 1) % ARENAS.length]!;
  const sim = new Sim(
      arena,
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
  let told = false;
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
    dispose: nothing,
  };
}
const def: GameDef = {
  id: 'steal-the-crown',
  title: 'Steal the Crown',
  blurb: 'Hold the crown. Run for your life.',
  min: 3,
  max: 8,
  rounds: 3,
  pad: 'steer',
  howTo: [
    'Drag on the left to run. Tap Dash on the right.',
    'Dash into whoever has the crown to steal it.',
    'Hold the crown the longest to win.',
  ],
  padText: { main: 'Drag to run', action: 'Dash' },
  music: 'music_crown',
  voice: 'v_steal_the_crown',
  create,
};
export default def;
