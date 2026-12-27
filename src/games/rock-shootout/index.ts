import type { Game, GameContext, GameDef, Player } from '../../shared/types';
import { Bots } from './bots';
import { Sim, type Events } from './sim';
import { ARENAS } from './tune';
import { View } from './view';

/** Passes events on once the view exists; stays silent while tests fast-forward. */
function relay(get: () => View | null): Events {
  return {
    shoot: (i, g) => get()?.shoot(i, g),
    hit: (i, by, d) => get()?.hit(i, by, d),
    down: (i, by) => get()?.down(i, by),
    block: i => get()?.block(i),
    back: i => get()?.back(i),
    hop: (x, z) => get()?.hop(x, z),
    fizz: (x, z, by) => get()?.fizz(x, z, by),
    chip: (k, x, z) => get()?.chipped(k, x, z),
    smash: k => get()?.smash(k),
    land: k => get()?.land(k),
    bonus: (k, first) => get()?.bonus(k, first),
    take: (i, kind) => get()?.take(i, kind),
    empty: i => get()?.empty(i),
    lead: i => get()?.lead(i),
    second: s => get()?.second(s),
    extra: () => get()?.extra(),
    end: () => get()?.end(),
  };
}
function create(ctx: GameContext): Game {
  let view: View | null = null,
    told = false;
  const P = ctx.players,
    at = new Map(P.map((p, i) => [p.id, i])),
    arena = ARENAS[(ctx.round - 1) % ARENAS.length]!;
  const sim = new Sim(
      arena,
      P.length,
      {
        pad: i => ctx.pad(P[i]!.id),
        tap: i => ctx.tap(P[i]!.id),
        bot: i => P[i]!.bot || P[i]!.away,
        random: () => ctx.random(),
      },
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
  id: 'rock-shootout',
  title: 'Rock Shootout',
  blurb: 'Dodge the rocks. Blast your friends.',
  min: 2,
  max: 8,
  rounds: 3,
  pad: 'steer',
  howTo: [
    'Drag on the left to run. You shoot where you face.',
    'Hold Shoot on the right. Three hits is a knockout.',
    'Grab the bonuses. Most knockouts wins.',
  ],
  padText: { main: 'Drag to run', action: 'Shoot' },
  music: 'music_rocks',
  voice: 'v_rock_shootout',
  create,
};
export default def;
