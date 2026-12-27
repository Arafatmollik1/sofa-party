import type { GameDef } from '../../shared/types';
import { Sim } from './sim';
import { View } from './view';

const RULES = ['', 'Mind the hole', 'Watch the penguin', 'The bridge will break', 'Small ice, big hits'];
const place = (n: number) =>
  `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const def: GameDef = {
  id: 'bumper-ice',
  title: 'Bumper Ice',
  blurb: 'Shove everyone into the cold water.',
  min: 2,
  max: 8,
  rounds: 5,
  pad: 'aim',
  howTo: [
    'Drag in the direction you want to go, then let go to dash.',
    'Hit others hard to send them flying off the ice.',
    'The ice breaks away. Last one standing wins.',
  ],
  padText: { main: 'Drag to aim, let go to dash' },
  music: 'music_ice',
  voice: 'v_bumper_ice',
  create(ctx) {
    const sim = new Sim(ctx),
      view = ctx.quiet ? null : new View(ctx, sim),
      rule = RULES[sim.kind - 1]!;
    sim.show = view;
    let told = !rule;
    const chips = () => {
      const two = sim.living === 2 && ctx.players.length > 2;
      for (const b of sim.bodies)
        ctx.hud.chip(
          b.p.id,
          b.mode === 'ice'
            ? { value: sim.done ? place(b.place) : 'In', lead: two || sim.done }
            : { value: place(b.place), dim: true },
        );
    };
    chips();
    return {
      update(dt) {
        sim.update(dt);
        if (!told && ctx.time > 0.7) {
          told = true;
          ctx.hud.banner(rule, 1700);
        }
        chips();
      },
      render(dt) {
        view?.frame(dt);
      },
      bot: p => sim.bot(p),
      dispose() {
        view?.dispose();
      },
    };
  },
};
export default def;
