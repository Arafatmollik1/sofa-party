# Sounds

A sound is a file in this folder, `<name>.mp3`, and the game plays it by name. A missing file is simply silent, so
the game runs without any of them.

## Why this folder is almost empty

The built-in sounds (effects, the announcer and the music) were made with ElevenLabs. Its terms allow them inside a
game, but not handed out as separate audio files. So they ship inside the downloadable Mac and Windows apps and
their updates, and are left out of this repository. If you run the game from source, it is silent until you add sounds of your own.

Do not copy the sound files out of the app into a public place, and do not add them to a pull request.

## Using your own sounds

Put any `.mp3` here under one of the built-in names and the game plays it. The names are listed in
`src/shared/types.ts` (`SfxName`, `VoiceName`, `MusicName`). Files in this folder are ignored by git.

- Effects: short, one event each (`bump_hard`, `splash`, `bell` and so on).
- Announcer: names starting with `v_` (`v_three`, `v_go`, `v_winner` and so on).
- Music: names starting with `music_`. The whole file is looped, so cut it to a clean loop.

## Sounds that come with a new game

A game that needs a sound of its own puts it in `free/` and plays it as `free/<name>`. Those files are part of the
repository, so they must be free for anyone to reuse: made by you, or CC0. Add a line for each one to `CREDITS.md`.
