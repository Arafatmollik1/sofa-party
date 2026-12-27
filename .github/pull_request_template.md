## What this changes

<!-- A few lines. For a new game: what the players do, and how a round is won. -->

## How I checked it

- [ ] `npm run check` passes
- [ ] `npm test` passes
- [ ] I played it with real phones

## For a new or changed game

<!-- Delete this part if the pull request is not about a game. -->

- [ ] `npm run sim -- <id>` passes, and no seat wins far more often than the others
- [ ] `npm run shot -- <id> 0 3 15` shows no errors, about 60 frames a second and at most about 150 draw calls, with 2
      and with 8 players
- [ ] I went through the "Done" list at the end of GAMES.md
- [ ] `public/covers/<id>.jpg` is included
- [ ] Only `src/games/<id>/`, `src/games/index.ts`, the cover and my own sounds changed

Pictures from `npm run shot`:

## Assets and licences

- [ ] Everything here is my own work, or its licence allows it to be used under MIT
- [ ] New sounds are my own work or CC0, sit in `public/audio/free/`, and have a line in `public/audio/CREDITS.md`
- [ ] No built-in sound files, and nothing from a service whose terms restrict sharing
- [ ] Nothing copyrighted: no characters, names, music or pictures from other games, films or shows
