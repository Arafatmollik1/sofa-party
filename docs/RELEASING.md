# Releasing a new version

```sh
npm run release -- minor "Two new maps for Bumper Ice."
```

Use `patch` for fixes, `minor` for new things, `major` for big changes. The text is what players read on their phone.
The command does the rest and takes a while, so leave it running:

1. It runs every check, writes the version and `CHANGELOG.md`, and pushes.
2. GitHub builds the apps, rehearses updates with them, and makes a **draft** release.
3. This computer signs the small update and adds it to the draft.

Then open the draft, look at it and press **Publish**. That is the moment everybody gets it. If the command stops while
it waits for GitHub, carry on with `npm run release -- --finish`. Add `--dry` to try it without changing anything.

## How an update reaches people

An installed app has two parts:

- **The app around the game**: Electron, `electron/launcher.ts` and the icon. About 120 MB to download. It never changes
  by itself, which is why no paid Apple certificate is needed.
- **The game**: everything in `dist/` with the sounds, plus `out/main.mjs`, the server and the window. A few MB.

When the app starts, `electron/updater.ts` reads `update.json` of the latest release. If that version is newer, it
downloads the game part in the background. Then the host's phone asks "Update now" or "Later", only in the lobby. After
a yes the app restarts, `electron/launcher.ts` starts the newest version it has, and the phones return to their seats.

If a new version does not show the lobby within 45 seconds, or crashes, the launcher goes back to the version before
and does not offer the bad one again. To repair a bad release, release a higher version.

## When people need the whole app

A small update cannot change Electron, the launcher or the icon. If one of those changed, the release command stops and
asks you to choose:

- `--full`: raises `sofa.shell` in `package.json`. The phone then says that this version is a new download, and opens
  the page on the computer.
- `--small`: the game also works in the app people have. New downloads get the new parts, everybody else gets the game.

Changing what the launcher hands to the game (`Launch` in `electron/launcher.ts`) always needs `--full`.

## The key

Updates are signed, and the app refuses everything else. The public half is `electron/update-key.pub`. The private half
is only on the maintainer's computer, in `../sofa-party-keys/update-key.pem` next to the repository
(`UPDATE_SIGNING_KEY_FILE` points somewhere else). It is not on GitHub, so somebody who breaks into the GitHub account
still cannot send an update to the players. Never put it in the repository, a GitHub secret, an issue or a log.

Keep a copy somewhere safe. Without the key, people with the app can only move on by downloading a new one.

If you publish your own version of Sofa Party, change `homepage` in `package.json`, and make a key of your own:

```sh
mkdir -p ../sofa-party-keys
openssl genpkey -algorithm ed25519 -out ../sofa-party-keys/update-key.pem
openssl pkey -in ../sofa-party-keys/update-key.pem -pubout -outform DER | base64 > electron/update-key.pub
```

## Trying it

`npm test -- --app` ends with a rehearsal: the real app, hidden, installs a good update, refuses forged and damaged
ones, and goes back from broken ones. `npm run pack`, after a build, makes the real update files in `release/` without
publishing them.
