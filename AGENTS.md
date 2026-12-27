# Instructions for AI coding agents

Sofa Party: party games on a TV, phones as controllers. One computer runs a small Node server, a TV page and a phone
page. TypeScript, Three.js, Vite. The usual task here is to add or improve a game.

Read [GAMES.md](GAMES.md) before writing game code. It is the full guide. This file is the short version.

## Layout

| Path                                            | What it is                                                                | Change it?                                                     |
| ----------------------------------------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `src/games/<id>/`                               | One folder for each game. Exports a `GameDef`.                            | Yes: your own game's folder.                                   |
| `src/games/index.ts`                            | The list of games.                                                        | Only through `npm run new-game`, or to remove your game again. |
| `templates/game/`                               | The template that `new-game` copies. A complete small game with comments. | Read it.                                                       |
| `src/shared/types.ts`                           | The contract between a game and the rest.                                 | No.                                                            |
| `src/tv/round.ts`                               | Runs one round. Shows who calls what and when.                            | No.                                                            |
| `src/tv/kit/`, `src/shared/look.ts`             | Helpers for games: figures, effects, chips, lights, maths, seat colours.  | No.                                                            |
| `src/tv/`, `src/phone/`, `server/`, `electron/` | TV screen, phone controller, server, desktop app.                         | No.                                                            |
| `tools/`                                        | The check commands.                                                       | No.                                                            |
| `public/covers/<id>.jpg`                        | The lobby picture for a game.                                             | Yes, made with `npm run cover`.                                |
| `public/audio/free/`                            | Sounds a game brings along.                                               | Yes, see the rules below.                                      |

"No" means: not as part of a game. If something there is wrong or missing, work around it inside the game folder and
tell the user what you found. Do not fix it on the side.

## Commands

```sh
npm install
npm run new-game -- <id> "<Title>"   # copy the template to src/games/<id>/ and add it to the list
npm run check                        # tsc and prettier --check
npm run format                       # prettier --write
npm run sim -- <id>                  # many bot rounds, fast. Must end with "All good"
npm run sim -- all                   # every game
npm run shot -- <id> 0 3 15          # PNG pictures in shots/ at those seconds of play, plus fps, draw calls, page errors
npm run shot -- <id> 15 --bots 8     # options: --bots n --seed n --round n --out dir
npm run cover -- <id> [second]       # writes public/covers/<id>.jpg
npm test                             # everything CI runs. Takes a few minutes
```

`sim`, `shot` and `cover` start their own dev server and their own hidden browser, and close both. Do not start a server
for them. Run them one at a time. They exit with a code other than 0 when something is wrong.

To look at a game by hand: `npm run dev`, then open the printed address with `/tv.html?dev=<id>&bots=6&seed=1` added.
`&me=1` puts the first player on the arrow keys and space.

## How to work

1. Run `npm run new-game -- <id> "<Title>"`. Read the three files it made. They already form a working game.
2. Read `src/shared/types.ts` and `src/tv/round.ts`, and the kit files you will use.
3. Change the game in small steps. After each step run `npm run check` and `npm run sim -- <id>`.
4. Run `npm run shot -- <id> 0 3 15` and open every picture. You cannot judge a game you have not looked at. Check with
   `--bots 2` and `--bots 8` too.
5. Make the cover with `npm run cover -- <id>` and look at it.
6. Go through the "Done" list at the end of GAMES.md.

## Hard rules

- Rules of the game run in `update(dt)`, in fixed steps of 1/60 s. Everything random that affects play comes from
  `ctx.random()`. No `Math.random()`, `Date.now()`, `performance.now()` or `setTimeout` in anything that affects who
  wins. The same seed must replay the same round.
- Drawing goes in `render(dt)`. It runs in every phase, also before the round starts, and gets `dt = 0` while paused. It
  must never change the result.
- When `ctx.quiet` is true, build no scene and no view. Tests fast-forward rounds this way.
- Every round ends by itself through a hard time limit. Call `ctx.finish(order)` once, with every player's id exactly
  once, best first, ties in the same inner array.
- After `finish`, `update` still runs for about 2.4 s. The result must not change and the screen must not freeze.
- Read `ctx.tap(id)` or `ctx.shot(id)` on every step for every player, also for players who cannot act right now.
- `pad.y` points down the TV screen, which is +Z for a camera looking from +Z. Up on the phone is up on the TV.
- `bot(p)` must work for every player, not only for `p.bot`: it also plays for a human whose phone dropped. Bots react
  late, aim a little off, differ by seat, and use `ctx.random()`.
- Each player has their seat colour, a name tag and a ring on the ground. Never tell players apart by colour alone.
- Tunable numbers go in one object at the top of the game.
- No allocation in per-step or per-frame code. Share geometries and materials, use `InstancedMesh` for repeats, one
  shadow light (`addLights`), at most about 150 draw calls with 8 players.
- Text on the TV only through `ctx.hud` and `nameTag`.
- No new npm packages. No downloaded models, textures or fonts: build from Three.js geometry and canvas textures.
- Sounds: use the built-in names from `src/shared/types.ts`. Their files are not in the repository, so running from the
  code is silent and that is expected. Do not try to fetch, generate or add them. A new sound may only be added as
  `public/audio/free/<name>.mp3` (played as `free/<name>`) when the user supplies a file that is their own work or CC0,
  with a line in `public/audio/CREDITS.md`.
- Nothing copyrighted: no characters, names, music or pictures from existing games, films or shows.
- Do not edit `package.json`, `package-lock.json`, `tsconfig.json`, anything in `.github/`, or another game's folder as
  part of adding a game.

## Done means

- `npm run check` passes.
- `npm run sim -- <id>` ends with "All good", and its numbers are believable: rounds do not all look the same, and no
  seat wins nearly every time.
- `npm run shot -- <id> 0 3 15` reports no page errors and about 60 frames a second, and you have looked at the
  pictures: the arena is there at second 0, players can be told apart, it is clear what is happening.
- The "Done" list in GAMES.md is ticked off, or you have told the user which points are open.
- `public/covers/<id>.jpg` exists.
- The project is clean: no stray files, nothing left in `shots/` that the user did not ask for, no server left running.

Say plainly what you did not check. An agent cannot hold a phone, so the user still has to play the game with real
phones before it counts as finished.
