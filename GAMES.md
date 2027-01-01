# How to build a game for Sofa Party

A game is one folder, `src/games/<id>/`. It plays one round at a time and says who won. Everything around the round is
already there: the lobby, joining by QR code, the rules card, the 3-2-1 count, points between rounds, the podium,
pausing, and phones that drop out and come back.

Keep the players in mind while you build. They sit about 3 metres from a TV, they are between 6 and 70 years old, there
are 2 to 8 of them, and each holds a phone they are not looking at.

## Start from the template

```sh
npm install
npm run new-game -- pillow-fight "Pillow Fight"
npm run dev
```

`new-game` copies `templates/game/` to `src/games/pillow-fight/` and adds the game to `src/games/index.ts`. What you get
is a small finished game (grab the stars, ram the others to steal theirs), so you start from something that runs and
change it step by step. The id is lowercase words joined by dashes.

`npm run dev` prints an address. Add this to it to see your game played by computer players, with no game server and no
phones:

```
/tv.html?dev=pillow-fight&bots=6&seed=1
```

| Option            | What it does                                                                                          |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| `dev=<id>`        | The game to run. Rounds follow each other until you close the page.                                   |
| `bots=<n>`        | Number of players, at most the game's `max`. Default 6.                                               |
| `seed=<n>`        | The random seed of the first round. The next round uses the next number. Default 1.                   |
| `round=<n>`       | Start at this round number. Default 1.                                                                |
| `intro=<seconds>` | How long the still moment before the start lasts. Default 1, `0` skips it.                            |
| `me=1`            | You play the first player: arrow keys move, space is the action button (or lets go of an aimed shot). |

The page reloads when you save a file.

## What to read first

| File                     | What it is                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `src/shared/types.ts`    | The contract: `GameDef`, `GameContext`, `Game`, `Player`, the sound names.                         |
| `src/tv/round.ts`        | Runs one round. Short, and it shows exactly who calls what and when.                               |
| `src/tv/kit/`            | Helpers for games: `figure.ts`, `fx.ts`, `hud.ts`, `math.ts`, `stage.ts`.                          |
| `src/shared/look.ts`     | Seat colours and shapes, faces.                                                                    |
| `templates/game/`        | The template, with comments that say why each part is there.                                       |
| `src/games/ring-rumble/` | A full game, split into `tune.ts`, `api.ts`, `sim.ts`, `bots.ts`, `set.ts`, `view.ts`, `index.ts`. |

## The contract

`src/games/<id>/index.ts` exports one `GameDef` as its default export.

```ts
const def: GameDef = {
  id: 'pillow-fight', // the folder name
  title: 'Pillow Fight', // shown in the lobby and on the rules card
  blurb: 'Knock everybody off the bed.', // one line under the title in the lobby
  min: 2, // players, 2 to 8. The computer fills empty seats.
  max: 8,
  rounds: 3, // rounds in one match
  pad: 'steer', // which controller the phones show, see below
  // exactly three short lines for the rules card
  howTo: ['Drag to run.', 'Tap Swing to hit.', 'Last one on the bed wins.'],
  padText: { main: 'Drag to run', action: 'Swing' }, // words on the phone
  music: 'music_lobby', // looped during the game
  create, // called once for every round
};
export default def;
```

`voice` is optional: an announcer line with the game's name, played before round 1. Leave it out unless you bring a
sound for it.

### The three controllers

| `pad`      | On the phone                                           | What the game reads                                                                                                                                            |
| ---------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'steer'`  | One side: drag to move. Other side: one action button. | `ctx.pad(id)` gives `x`, `y` (length 0 to 1) and `held`. `ctx.tap(id)` is true once for each press of the button. `pad.r` stays true while the button is held. |
| `'aim'`    | Drag anywhere, let go to fire.                         | `ctx.pad(id)` gives the drag while the finger is down. `ctx.shot(id)` gives the direction once when the finger lets go.                                        |
| `'halves'` | Hold the left or the right half of the screen.         | `ctx.pad(id).l` and `.r`. Both can be true.                                                                                                                    |

Players choose on their phone which side they move with, so do not write "on the left" or "on the right" in the rules.

`x` is to the right. `y` is **down the TV screen**, towards the viewer. With the usual camera, which looks from +Z
towards the middle, that makes `pad.y` the +Z direction. Keep the camera so that up on the phone is up on the TV.

### `create(ctx)` and the round

`create(ctx)` is called once for every round and returns a `Game`:

```ts
interface Game {
  update(dt: number): void; // the rules. Fixed steps of 1/60 s, while the round is played and for a moment after it ends
  render(dt: number): void; // the picture. Every frame, in every phase
  bot(p: Player): BotMove; // what a computer player does. Called 60 times a second, just before update
  dispose?(): void; // only for things outside ctx.scene
}
```

A round goes through four phases, which you can read in `ctx.phase`:

1. `'intro'`: the rules card is up (round 1 only). Only `render` runs. Show the arena with everybody in place and the
   camera moving gently.
2. `'count'`: 3, 2, 1. Still only `render`.
3. `'play'`: `bot` and `update` run 60 times a second, `render` every frame. `ctx.time` counts the seconds.
4. `'over'`: you called `ctx.finish`. `update` and `render` keep running for about 2.4 seconds, so the ending must still
   look alive. Nothing you do now can change the result.

Then the scene is thrown away for you: every geometry, material and texture in `ctx.scene` is disposed. `dispose()` is
only needed for things you put elsewhere, such as an event listener.

Players can change between rounds, because people join and leave. Within a round, `ctx.players` stays the same.

What `ctx` gives you:

| Member                                                   | Use                                                                                                                                                             |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scene`, `camera`                                        | An empty Three.js scene and a camera (field of view 38) for this round. Add your world to the scene, place the camera in `render`.                              |
| `players`                                                | Who plays this round. Each has `id`, `seat` (0 to 7), `name`, `face`, `color` (a number such as `0xe02a31`), `css` (the same colour as text), `bot` and `away`. |
| `round`, `rounds`                                        | Which round this is, counted from 1, and how many there are. Use them to vary the arena.                                                                        |
| `phase`, `time`                                          | See above. `time` stands still while the game is paused.                                                                                                        |
| `pad(id)`, `tap(id)`, `shot(id)`                         | What the player's phone says. See the controllers above.                                                                                                        |
| `random()`                                               | A number from 0 to 1 from this round's seed. Use it for everything that affects play.                                                                           |
| `figure(p)`                                              | A toy figure for that player, added to the scene and animated for you.                                                                                          |
| `fx`                                                     | Particles, ground rings, camera shake.                                                                                                                          |
| `hud`                                                    | The player chips at the top, the timer and the banner.                                                                                                          |
| `sfx(name, { volume, rate })`, `loop(name)`, `say(name)` | Sounds. See [Sounds](#sounds).                                                                                                                                  |
| `tell(id, message)`                                      | Sends a note, a cooldown, a buzz or a mood to one player's phone.                                                                                               |
| `finish(order)`                                          | Ends the round.                                                                                                                                                 |
| `quiet`                                                  | True while tests fast-forward rounds. Nothing is drawn then, so build no scene. See [Rules and picture apart](#rules-and-picture-apart).                        |

### Ending a round

`ctx.finish(order)` takes the players' ids, best first. Players who tie go in the same inner list:

```ts
ctx.finish([['p3'], ['p1', 'p5'], ['p2']]); // p3 won, p1 and p5 share second place, p2 is last
```

Every player must be in it exactly once. Points go by place: 10, 7, 5, 4, 3, 2, 1, 0. Players who tie all get the points
of the better place. Only the first call to `finish` counts.

The shell has three safety nets, and a game should never need them. Players you leave out of `finish` are put last and
an error is logged. A round still running after 300 seconds ends as a tie for everybody. A game whose `update` keeps
throwing ends as a tie too.

## Rules every game follows

### Your folder

- A game lives in its own folder, `src/games/<id>/`, and changes nothing outside it except its line in
  `src/games/index.ts`, its cover and its own sounds. If the kit, the shell, the phone page or the server has a bug or
  lacks something, work around it in your game and open an issue, or send that change as its own pull request.
- No new npm packages. No downloaded models, textures or fonts. Build everything from Three.js geometry, textures drawn
  on a canvas, and the kit. This keeps the project small, and it keeps the licence of every file clear.

### Rules and picture apart

- Everything that affects who wins runs in `update`, in fixed steps, and takes its random numbers from `ctx.random()`.
  Never use `Math.random()`, the clock, `setTimeout` or the frame time for it. Then a seed always replays the same
  round, which is what makes a game testable.
- Everything cosmetic goes in `render(dt)`. It must cope with `dt = 0`, which is what it gets while the game is paused:
  move things by `dt` and they stand still by themselves. It also runs during `'intro'` and `'count'`, before the first
  `update`.
- Keep the rules in code that never touches Three.js, and let it report what happened (somebody was hit, somebody
  scored) to a separate view. The template and Ring Rumble both do this. When `ctx.quiet` is true, create no view at
  all: the tests then play thousands of rounds in seconds. While `ctx.quiet` is true, `fx`, `hud`, `sfx`, `say`, `loop`
  and `tell` already do nothing, and `render` is never called.
- After `finish`, the result stands. Let the winner jump and the confetti fall, and change nothing else.

### Input

- Read `ctx.tap(id)` or `ctx.shot(id)` once in every step for every player, also while that player is stunned, out or
  unable to act. A press nobody reads stays waiting and fires later, at the wrong moment.
- When a press comes just before the cooldown ends, remember it for about 0.15 seconds and act on it then. Without this,
  people feel the button "did not work".

### Rounds always end

- Every game has a hard time limit of its own, well under 300 seconds. 30 to 90 seconds is a good round.
- Call `ctx.finish` with every player exactly once, whatever happened: everybody fell off in the same step, nobody
  scored, one player was alone.

### Bots

- `bot(p)` returns what a phone would send: `{ x, y, held, l, r }`, plus `tap: true` for one press of the button, or
  `shot: { x, y }` for one release of an aimed shot.
- Bots must be fun, not perfect. Give them a reaction delay and an aim that is a little off, let them fail sometimes,
  and make them differ by seat (one is bold, one is careful), so that playing against six of them does not feel like six
  copies.
- What a bot does changes who wins, so bots also use `ctx.random()`.
- A bot also plays for a human whose phone dropped out (`p.away`), until they are back. So keep a bot ready for every
  seat, not only for players with `p.bot`.
- A round with only bots has to finish properly, with believable results. `npm run sim` checks this.

### Everybody can find themselves

- Each seat has a colour and a shape: red triangle, blue circle, green square, yellow star, pink heart, purple diamond,
  orange plus, cyan moon. Use `p.color`, and never colour alone: some players cannot tell red from green. The figure
  from `ctx.figure(p)` already carries the seat's shape on its head, and the chips at the top show it too.
- Give every player a name tag (`nameTag`) and a soft ring in their colour on the ground.
- Make the action big and readable from 3 metres. If something matters, it is large, it moves, and it makes a sound.

### Feel

- Squash and stretch on every jump, hit and landing (`figure.squash`). A short wind-up before a big move.
- Particles on impacts (`ctx.fx.burst`), a ring on the ground for things that land (`ctx.fx.ring`).
- Camera shake only on the big hits (`ctx.fx.shake`). If everything shakes, nothing does.
- A sound on every event.
- A hit should feel like time stops for 60 to 90 milliseconds. Get that feeling with a strong squash, not by really
  stopping time, because the rules must keep running in fixed steps.
- Faces: `figure.setMood('ouch', 0.6)` and friends.

### The phone

Players look at the TV, so the phone only says what they need to know without looking for it. Use
`ctx.tell(id, message)`:

| Field        | Use                                                                                                                    |
| ------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `cooldownMs` | Sweeps the action button for that long, after a dash or a shot.                                                        |
| `buzz`       | Vibrates for that many milliseconds, at most 400, when the player is hit. Android phones only.                         |
| `note`       | A short line at the top of the phone. At most 14 characters. It stays until you send another one, and `''` removes it. |
| `mood`       | `'out'` greys the pad when the player is out of the round, `'win'` celebrates, `'play'` goes back to normal.           |

Messages to bots go nowhere, so you can call `tell` for every player without checking.

### Speed

The game has to hold 60 frames a second at 1920x1080 on a laptop without a separate graphics card. The measure is a
MacBook Air M2 with 8 GB of memory.

- No allocation in code that runs every step or every frame: no `new`, no array or object literals, no `map` or
  `filter`. Make scratch objects once and reuse them.
- Share geometries and materials. Use `InstancedMesh` for anything that repeats.
- One light that casts shadows. `addLights` gives you that one.
- At most about 150 draw calls. `npm run shot` prints the number. Check it with 8 players.
- No post-processing.

### Look

- Chunky toys on a bright set. Materials are smooth and saturated, with a roughness between 0.3 and 0.7.
- Each game has its own strong colour world, so that people know which game is on from across the room.
- No dark science fiction, no neon, no gradients as decoration.
- Text on the TV only through `ctx.hud` and `nameTag`, in sentence case ("Double points!", not "DOUBLE POINTS!").

### Code

- Put every number worth tuning in one object at the top (`T` in the existing games): speeds, times, sizes, chances.
  Then anybody can change how the game feels without reading the rules.
- Few comments, and only for the reason behind something that is not obvious.
- TypeScript in strict mode, formatted with Prettier (`npm run format`).

## The kit

### Figures: `ctx.figure(p)` and `src/tv/kit/figure.ts`

`ctx.figure(p)` returns a `Figure`: a toy in the player's seat colour, with the player's face and the seat's shape on a
stalk on its head. Its origin is at the feet, it faces +Z, it is about 1.75 tall, and its body has a radius of 0.45. It
is already in the scene, and it is animated for you every frame.

| Member                       | Use                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `group`                      | Move and turn this: `group.position`, `group.rotation.y = Math.atan2(dirX, dirZ)`. Scale it to change the size.                                                    |
| `body`                       | Tilt or spin this for poses, such as leaning into a run or lying flat. The figure sets `body.scale` and `body.position.y` itself every frame, so do not set those. |
| `setMood(mood, seconds = 0)` | The face: `'happy'`, `'focus'`, `'ouch'`, `'dizzy'` or `'cheer'`. With `seconds`, the face goes back afterwards to the last mood set without seconds.              |
| `squash(v)`                  | A springy squash. Positive flattens, negative stretches. 0.2 is gentle, 0.6 is big.                                                                                |
| `walk(speed)`                | Feet and arms. 0 stands still, 1 is a brisk run.                                                                                                                   |
| `arms(up)`                   | Both arms up, or down again.                                                                                                                                       |
| `sit(on)`                    | Feet forward, for sitting.                                                                                                                                         |

`nameTag(text, cssColor, height = 0.42)` returns a sprite with outlined text that always faces the camera and is drawn
on top of everything. Add it to the figure's `group` or to the scene. `height` is in world units.

### Effects: `ctx.fx` and `src/tv/kit/fx.ts`

Cosmetic only. A position is any object with `x`, `y` and `z`.

| Call                                         | What it does                                                                                                                                                                                                                                                                  |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `burst(at, options)`                         | Throws out particles. Options, with their defaults: `count` 14, `speed` 3 (sideways), `up` 3, `size` 0.12, `life` 0.7 seconds, `gravity` 9, `drag` 1, `spread` 0.1 (how far from `at` they start), `colors` `[0xffffff]`, `floor` (a height they bounce on, none by default). |
| `confetti(at, count = 90)`                   | A burst in all the seat colours that falls slowly.                                                                                                                                                                                                                            |
| `ring(at, color, radius = 1.5, life = 0.45)` | A flat ring on the ground that grows and fades.                                                                                                                                                                                                                               |
| `shake(v)`                                   | Shakes the camera. 0.15 is a nudge, 0.6 is a big hit.                                                                                                                                                                                                                         |

There are 700 particles for the whole game. When they run out, the oldest ones are replaced.

### Chips, timer and banner: `ctx.hud` and `src/tv/kit/hud.ts`

| Call                             | What it does                                                                                                                                                                    |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chip(id, { value, dim, lead })` | Each player has a chip at the top with their shape and name. `value` is the short text beside the name: a score, lives, "Out". `dim` greys the chip, `lead` makes it stand out. |
| `timer(seconds)`                 | The clock under the chips, in whole seconds, rounded up. It changes its look for the last 10. `timer(null)` hides it.                                                           |
| `banner(text, ms = 1400, seat)`  | A big line across the screen for that long. With `seat` it takes that seat's colour.                                                                                            |

Both `chip` and `timer` ignore a call that changes nothing.

### Lights: `src/tv/kit/stage.ts`

`addLights(scene, size = 16, { sky, ground, sun, intensity })` adds a soft light from the sky and one sun whose shadows
cover `size` world units around the middle. It returns `{ hemi, sun }`, so you can move the sun or change the
brightness. Set `castShadow` and `receiveShadow` on your own meshes. The rest of the file belongs to the shell.

### Small maths: `src/tv/kit/math.ts`

| Function                                    | Use                                                                                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clamp(v, a, b)`, `lerp(a, b, t)`           | The usual.                                                                                                                                            |
| `damp(a, b, rate, dt)`                      | Moves `a` towards `b` smoothly, the same at any frame rate. A higher `rate` is faster. Stands still when `dt` is 0.                                   |
| `dampAngle(a, b, rate, dt)`, `wrapAngle(a)` | The same for angles, the short way round.                                                                                                             |
| `easeOut(t)`, `easeOutBack(t)`              | Easing for `t` from 0 to 1. The second one overshoots a little.                                                                                       |
| `rng(seed)`                                 | A random number function of your own. Use it for decoration that should look the same every time. For anything that affects play, use `ctx.random()`. |

### Seats and colours: `src/shared/look.ts`

`SEATS[seat]` has `name`, `hex` and `shape`. `css(hex)` turns a colour number into text for a canvas. `onColor(seat)` is
the text colour that is readable on that seat's colour. `shapePoints(seat)` gives the outline of the seat's shape, to
build a mesh or a drawing from.

## Sounds

A sound is a file, `public/audio/<name>.mp3`, played by name.

```ts
ctx.sfx('bump_hard', { volume: 0.7, rate: 1.1 }); // one effect. rate changes speed and pitch
ctx.say('v_ten'); // an announcer line
const wind = ctx.loop('charge'); // a sound that keeps going. It starts silent
wind.set(0.5, 1.2); // volume and rate, as often as you like
wind.stop(); // or leave it: it stops when the round ends
```

The built-in names are the three lists in `src/shared/types.ts`:

- Effects (`SfxName`): `ui_move`, `ui_pick`, `join`, `leave`, `count_tick`, `count_go`, `win_fanfare`, `points_tick`,
  `dash`, `bump_soft`, `bump_hard`, `ice_crack`, `splash`, `charge`, `boost`, `pickup`, `shoot`, `hit`, `rock_break`,
  `smack`, `slam`, `rope`, `bell`, `chair`, `crown_grab`, `crown_drop`, `stun`, `respawn`, `crowd_cheer`, `crowd_ooh`.
- Announcer (`VoiceName`): `v_three`, `v_two`, `v_one`, `v_go`, `v_ten`, `v_winner`, `v_draw`, `v_final`, `v_welcome`,
  `v_and_out`, `v_crown_stolen`, and one line with the name of each built-in game.
- Music (`MusicName`): `music_lobby`, `music_ice`, `music_rocks`, `music_crown`, `music_ring`.

A game may use any of them. Vary `rate` a little between players or hits, so that a sound heard often does not get dull.

**The built-in sound files are not in this repository.** They were made with ElevenLabs, whose terms do not allow
sharing them as separate files, so they only ship inside the downloadable app. When you run the game from the code it is
silent, unless you put files of your own in `public/audio/`. The game copes with a missing file: nothing plays and
nothing breaks. So you can use every built-in name, you will just not hear it while developing. `public/audio/README.md`
says more.

Two things follow from this:

- Never let a sound be the only sign of something. People also play with the TV muted.
- Do not add the built-in sound files to a pull request.

### A new sound for your game

1. Put the file in `public/audio/free/<name>.mp3`.
2. Play it as `free/<name>`: `ctx.sfx('free/pillow_thump')`. The same works for `music` and `voice` in the `GameDef`.
3. Add a line to `public/audio/CREDITS.md` with the file, where it comes from and its licence.

The file must be free for everybody to pass on: either you made it yourself (recorded or synthesised) and give it to the
project, or it is CC0. Nothing made with a service whose terms restrict sharing the files, which rules out most AI sound
generators. Nothing copyrighted, however short. Keep effects short and small. Music is looped as a whole file, so cut it
to a clean loop.

## The cover

The lobby shows `public/covers/<id>.jpg` on the game's poster. Without the file, the poster shows only the title.

```sh
npm run cover -- pillow-fight          # second 6 of a round with 6 computer players
npm run cover -- pillow-fight 14 --bots 4 --seed 3
```

It writes a 900x1000 picture, cut from the middle of the TV screen, without the chips and the timer. Try a few seconds
and seeds until the middle of the screen shows what the game is about, then look at the file. Add it to your pull
request.

## Checking your work

Each of these starts what it needs by itself and closes it again. They use one hidden browser each, so run them one
after another, not side by side.

```sh
npm run check
```

Type check and formatting. `npm run format` fixes the formatting.

```sh
npm run sim -- pillow-fight        # 20 rounds for each number of players
npm run sim -- pillow-fight 100    # more rounds
npm run sim -- all                 # every game, 8 rounds each
```

Plays rounds with computer players only, far faster than real time, with 2, 3, 4, 6 and 8 players (as far as the game's
`min` and `max` allow). For each number of players it prints the shortest, the middle and the longest round, and how
often each seat won. It fails when a round does not finish, when something throws, or when the same seed gives a
different result the second time. Read the numbers too: every round ending at exactly the time limit, or one seat that
always wins, means something is off.

```sh
npm run shot -- pillow-fight 0 3 12 30
npm run shot -- pillow-fight 20 --bots 8 --seed 4 --round 2 --out /tmp/pictures
```

Saves a 1920x1080 picture at each of those seconds of play to `shots/` (or the folder after `--out`), and prints frames
a second, slow frames, draw calls and errors from the page. Second 0 is the still moment before the start. Look at every
picture: can you tell who is who, what is going on, and who is winning? Check with 2 players and with 8.

```sh
npm test
```

Everything the project checks automatically: it builds, plays bot rounds of every game, and runs the whole flow with
phones and TV in a hidden browser. This takes a few minutes. Run it once before you send your game in.

And play it. Use `npm run dev` with `&me=1` for a first feel, then `npm start` and real phones, with at least one other
person. Many problems only show when people play: a button that feels late, a rule nobody understands, a camera that
hides the action.

## Done

- [ ] `npm run check` passes.
- [ ] `npm run sim -- <id>` passes, and the numbers make sense: rounds differ in length or in score, and no seat wins
      far more than the others.
- [ ] `npm run shot -- <id> 0 3 15` with 2 and with 8 players: no errors, about 60 frames a second, at most about 150
      draw calls, and every picture is readable.
- [ ] The still moment before the start (second 0) shows the arena with everybody in place.
- [ ] The ending still moves, and it is clear who won.
- [ ] Every round ends by itself, and `finish` gets every player once.
- [ ] Nothing that affects play uses `Math.random()` or real time.
- [ ] Bots make mistakes, differ by seat, and play for a player whose phone dropped.
- [ ] Each player has a name tag, their seat colour and a ring on the ground.
- [ ] The phone gets a cooldown after the action, a buzz on hits, and `mood: 'out'` for players who are out.
- [ ] Every event has a sound, and the game is still clear without any sound.
- [ ] The numbers are in one object at the top.
- [ ] `public/covers/<id>.jpg` is there.
- [ ] New sounds are in `public/audio/free/`, with a line each in `public/audio/CREDITS.md`.
- [ ] Nothing outside `src/games/<id>/` changed, except `src/games/index.ts`, the cover and your sounds.
- [ ] You played it with real phones.
