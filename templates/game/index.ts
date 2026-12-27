import type { Game, GameContext, GameDef } from '../../src/shared/types';
import { Bots, Sim } from './sim';
import { View } from './view';

/**
 * One call is one round. The shell around it shows the rules card, counts 3-2-1, hands out points,
 * builds the podium and handles pausing and phones that drop. A game only plays its round and says who won.
 */
function create(ctx: GameContext): Game {
  const P = ctx.players,
    index = new Map(P.map((p, i) => [p.id, i]));
  // While tests fast-forward thousands of rounds (ctx.quiet) nothing is drawn, so nothing is built.
  let view: View | null = null;
  const sim = new Sim(
    P.length,
    { pad: i => ctx.pad(P[i]!.id), tap: i => ctx.tap(P[i]!.id), random: () => ctx.random() },
    {
      dash: i => view?.dash(i),
      take: (i, star) => view?.take(i, star),
      ram: (i, who, stole) => view?.ram(i, who, stole),
      end() {
        // Every player exactly once, best first, ties in the same inner list. After this the result cannot change.
        ctx.finish(sim.order().map(group => group.map(i => P[i]!.id)));
        view?.end();
      },
    },
  );
  const bots = new Bots(
    sim,
    P.map(p => p.seat),
    () => ctx.random(),
  );
  if (!ctx.quiet) view = new View(ctx, sim);
  return {
    // Fixed steps of 1/60 s while the round is played, and for a moment after it ends.
    update: dt => sim.step(dt),
    // Every frame in every phase, also before the start and while paused (dt is 0 then).
    render: dt => view?.frame(dt),
    bot: p => bots.move(index.get(p.id)!),
  };
}

const def: GameDef = {
  id: 'template-game',
  title: 'Template Game',
  blurb: 'Grab the stars. Ram the others to steal theirs.',
  min: 2,
  max: 8,
  rounds: 3,
  pad: 'steer',
  howTo: [
    'Drag on the left to run.',
    'Run into a star to pick it up.',
    'Tap Dash and ram somebody to steal a star. Most stars wins.',
  ],
  padText: { main: 'Drag to run', action: 'Dash' },
  music: 'music_lobby',
  create,
};
export default def;
