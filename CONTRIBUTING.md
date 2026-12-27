# Contributing to Sofa Party

Thank you for wanting to help. Sofa Party is a set of party games for a TV, with phones as controllers, and the best
thing you can add is a new game.

## Set up

You need [Node.js](https://nodejs.org) 22.13 or newer, and Google Chrome or Chromium for the checks that run in a hidden
browser.

```sh
git clone https://github.com/Arafatmollik1/sofa-party.git
cd sofa-party
npm install
npm start
```

`npm start` builds everything and opens the game the way the downloadable app does. Join with a phone on the same Wi-Fi
to try it.

Run from the code, the game is silent. The built-in sound files are not in the repository, because the terms they were
made under do not allow sharing them as separate files. They only ship inside the downloadable app. Everything works
without them. [public/audio/README.md](public/audio/README.md) explains how to add sounds of your own.

If the checks cannot find a browser, run `npx playwright-core install chromium`, or set `CHROME_PATH` to a Chrome or
Chromium program.

## Commands

| Command                              | What it does                                                                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `npm start`                          | Builds, then opens the desktop app.                                                                                                     |
| `npm run dev`                        | The Vite dev server, for working on a game. Open the address it prints with `/tv.html?dev=<id>&bots=6` added.                           |
| `npm run serve`                      | Only the game server. Open the TV address it prints in a browser on the same computer.                                                  |
| `npm run build`                      | Builds the pages and the app code.                                                                                                      |
| `npm run check`                      | Type check (`tsc`) and formatting (`prettier --check`).                                                                                 |
| `npm run format`                     | Formats every file with Prettier.                                                                                                       |
| `npm test`                           | Every automatic check: builds, plays bot rounds of every game, and runs the phone and TV flow in a hidden browser. Takes a few minutes. |
| `npm run new-game -- <id> "<Title>"` | Starts a new game from the template.                                                                                                    |
| `npm run sim -- <id\|all> [rounds]`  | Plays many rounds with computer players only and checks that they finish.                                                               |
| `npm run shot -- <id> [seconds...]`  | Saves pictures of a game at those seconds, and prints frame rate, draw calls and errors.                                                |
| `npm run cover -- <id> [second]`     | Makes the picture the lobby shows for a game.                                                                                           |

## What is welcome

**New games, first of all.** [GAMES.md](GAMES.md) is the full guide. In short: `npm run new-game -- <id> "<Title>"`
gives you a small working game to change, and the guide ends with a list that says when a game is done. If you are not
sure an idea fits, open a "Game idea" issue first and describe it in a few lines.

A game fits when:

- 2 to 8 people can play it at once on one TV, and a round takes a minute or so,
- somebody who has never played it understands it from three short lines and one look at the screen,
- it works with one of the three phone controllers (drag and let go, hold left or right, or drag to move plus one
  button),
- children and grandparents can both enjoy it. No gore, nothing frightening, nothing that needs reading fast.

Also welcome:

- Fixes for bugs, with the steps that show the bug.
- Making an existing game fairer or clearer. Say what you saw and how you tested the change, for example the
  `npm run sim` numbers before and after.
- Sounds that are free to share, to replace built-in ones that are missing from the repository.
- Clearer wording in the documents.

Please ask first, in an issue, before you start on any of these, so that your work is not wasted:

- changes to the kit (`src/tv/kit`), the round runner or the contract in `src/shared/types.ts`, because every game
  depends on them,
- a new npm package,
- accounts, online play, ads, tracking or anything that needs the internet. Sofa Party runs on one computer in one
  living room, and that is the point.

## Sending a pull request

1. Make a branch for your change. One game or one fix in each pull request.
2. Keep a game inside `src/games/<id>/`, plus its line in `src/games/index.ts`, its cover in `public/covers/` and its
   sounds in `public/audio/free/`. If your game needs a change somewhere else, send that as a separate pull request, so
   it can be looked at on its own.
3. Run these, and fix what they find:

   ```sh
   npm run check
   npm run sim -- <id>
   npm run shot -- <id> 0 3 15
   npm test
   ```

4. Play it with real phones and at least one other person.
5. Open the pull request and fill in the list it shows you. For a game, add two or three of the pictures from
   `npm run shot`.

## Assets and licences

The code is under the [MIT licence](LICENSE). By sending a pull request you agree that your contribution is under that
licence too, and you confirm that you have the right to give it.

Sofa Party is meant to stay free for anybody to copy and build on, so every file in the repository must be free to pass
on:

- **Pictures and 3D shapes:** build them in code, from Three.js geometry and textures drawn on a canvas. No downloaded
  models, textures or fonts.
- **Sounds:** a new sound goes in `public/audio/free/` and must be your own work or CC0, with a line in
  [public/audio/CREDITS.md](public/audio/CREDITS.md) that says which. Do not add sounds made with a service whose terms
  restrict sharing the files, which rules out most AI sound generators. Do not add the built-in sound files from the
  downloadable app.
- **Nothing copyrighted:** no characters, names, music, sound clips or pictures from existing games, films or shows,
  however short or small.
- **Code from elsewhere:** only if its licence allows use under MIT, and say where it came from in the pull request.
- **AI coding tools** are fine to use. You are still the one who checks that the result works, follows GAMES.md, and
  copies nobody's work. [AGENTS.md](AGENTS.md) has the instructions for such tools.

## What CI checks

Every pull request runs the same two commands on GitHub's machines:

- `npm run check`: types and formatting.
- `npm test`: the build, bot rounds of every game (your new one too, once it is in `src/games/index.ts`), the whole flow
  with phones and TV, and a start of the desktop app.

A pull request can be merged when both are green and somebody has played the change.

## Bugs and ideas

Use the issue forms: "Bug" for something that goes wrong, "Game idea" for a game you would like to see or build. For a
bug, the most useful things are what you did, what happened, and which computer, TV connection and phones were in use.

Please be kind to each other. This is a project about playing together.
