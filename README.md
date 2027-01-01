# Sofa Party

Party games on your TV, with everybody's phone as a controller.

One computer runs the whole thing. Plug it into the TV, open Sofa Party, and people join by scanning a QR code. There
is nothing to install on the phones, no accounts, and no internet connection is needed: the phones talk straight to
your computer over your home Wi-Fi.

![The lobby on the TV: a QR code, the four games and a long sofa](docs/lobby.jpg)

## The games

2 to 8 players. The computer fills empty seats with bots, so two people can already play.

|                                                                  |                     |                                                                                                  |
| ---------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------ |
| <img src="public/covers/bumper-ice.jpg" width="150" alt="">      | **Bumper Ice**      | Shove everyone into the cold water. Drag to aim, let go to dash.                                 |
| <img src="public/covers/rock-shootout.jpg" width="150" alt="">   | **Rock Shootout**   | Dodge the flying rocks and blast your friends. Most knockouts wins.                              |
| <img src="public/covers/steal-the-crown.jpg" width="150" alt=""> | **Steal the Crown** | Hold the crown for as long as you can while everyone chases you. 3 players or more.              |
| <img src="public/covers/ring-rumble.jpg" width="150" alt="">     | **Ring Rumble**     | Wrestling. Smack, throw, bounce off the ropes and dive from the corners. Last one standing wins. |

Want another one? [Build it](#build-your-own-game). That is what this project is for.

## Install

Download the latest version from the [Releases page](https://github.com/Arafatmollik1/sofa-party/releases).

### Mac

1. Open `Sofa-Party-…-mac.dmg` and drag Sofa Party into Applications.
2. Open it. The first time, macOS says it cannot check the app, because the app is not signed with a paid Apple
   certificate. Close that message, open **System Settings → Privacy & Security**, scroll down and click
   **Open Anyway**. Small updates later do not ask again.

For Macs with an Apple chip (M1 or newer). On an Intel Mac, [run it from the code](#run-it-from-the-code).

### Windows

1. Run `Sofa-Party-…-windows-setup.exe`.
2. Windows shows "Windows protected your PC", for the same reason. Click **More info**, then **Run anyway**.
3. The first time the game starts, Windows asks whether Sofa Party may use your network. Allow it on **private
   networks**. Without this, the phones cannot reach the game.

### Linux, or straight from the code

See [Run it from the code](#run-it-from-the-code).

### Updates

When there is a new version and the computer is online, the first person to join gets a popup on their phone. Tap
**Update now**, and the game restarts by itself with everybody still in their seat. Now and then a version needs a new
download; the popup says so and opens the page on the computer. Versions 1.0 and 1.0.1 cannot do this yet, so download
the latest one by hand once.

## Play

1. Connect the computer to the TV with an HDMI cable. Sofa Party opens full screen on the TV by itself. If it lands on
   the wrong screen, press **F6**.
2. Everyone joins the same Wi-Fi as the computer and scans the QR code with their phone camera.
3. The first person to join picks the game and presses Start.

Left-handed, or just used to it the other way around? Tap the cog on your phone and move with the right side instead. Each
phone remembers its own setting.

Keys on the computer: arrows pick a game, Enter starts or skips, Space pauses, Esc goes back. Close the window to stop.

### If something does not work

- **A phone cannot open the page.** Check that it is on the same Wi-Fi as the computer, not on mobile data and not on
  a guest network. Guest networks usually stop devices from seeing each other. On Windows, check the firewall question
  from step 3 above. A VPN on the computer can also get in the way.
- **It feels laggy.** Turn on Game mode on the TV for that HDMI input. If the computer is far from the router, a
  network cable helps more than anything else.
- **No sound.** Pick the TV as the sound output on the computer.
- **The address on the TV looks wrong.** The game shows the address it thinks phones should use. If the computer has
  several networks, start it from the code with `HOST_IP=192.168.x.x npm run serve` to choose one.

## Your data

Player names and scores are saved on your computer, so people keep their name and wins next time. They are not sent
anywhere. The app only goes online to ask GitHub whether there is a newer version, and to download it. The file lives in the app's data folder (`~/Library/Application Support/Sofa Party` on a Mac,
`%APPDATA%\Sofa Party` on Windows). Delete that folder to start fresh.

## Run it from the code

You need [Node.js](https://nodejs.org) 22.13 or newer.

```sh
git clone https://github.com/Arafatmollik1/sofa-party.git
cd sofa-party
npm install
npm start
```

`npm start` builds the pages and opens the same window as the downloaded app. `npm run serve` runs only the server;
open the TV address it prints in a browser on that computer.

Run this way, the game is **silent**. The built-in sounds are not in this repository, because the terms they were made
under do not allow sharing them as separate files. They are inside the downloadable apps.
[public/audio/README.md](public/audio/README.md) explains this and how to add sounds of your own.

## Build your own game

A game is one folder in `src/games/`. The TV screen, the phone controller, joining, bots filling seats, pausing,
scores and the podium are already done for you. You write what happens in a round.

```sh
npm run new-game -- hot-potato "Hot Potato"   # creates a small working game to start from
npm run dev                                   # then open the address it prints + /tv.html?dev=hot-potato&bots=6
npm run sim -- hot-potato                     # plays many bot rounds fast and checks they all finish
```

- [GAMES.md](GAMES.md) is the full guide: the rules a game follows, the helpers you get, and how to check your work.
- [CONTRIBUTING.md](CONTRIBUTING.md) explains how to send your game in.
- [AGENTS.md](AGENTS.md) is written for AI coding tools. Point yours at it and describe the game you want.

## How it works

- `server/` is a small Node server. It serves the pages, hands out seats, and passes what the phones send to the TV
  screen over WebSockets. Scores go into a local SQLite file.
- `src/tv/` is the TV screen: the lobby, the round flow and the 3D kit the games share (Three.js).
- `src/phone/` is the controller page the phones open.
- `src/games/` holds the games.
- `electron/` wraps it all into the desktop app and installs updates ([docs/RELEASING.md](docs/RELEASING.md)).

Commands: `npm run check` (types and formatting), `npm test` (builds, then plays bot rounds and runs the whole phone
and TV flow in a hidden browser), `npm run format`, `npm run dist` (builds the app for the system you are on).

## Licence

The code is under the [MIT licence](LICENSE). It uses [Three.js](https://threejs.org), [ws](https://github.com/websockets/ws)
and [uqr](https://github.com/unjs/uqr) (all MIT), [Electron](https://www.electronjs.org) (MIT), and the fonts
[Rubik](https://fonts.google.com/specimen/Rubik) and [Bagel Fat One](https://fonts.google.com/specimen/Bagel+Fat+One)
(SIL Open Font License). The built-in sounds are not covered by the MIT licence: see
[public/audio/CREDITS.md](public/audio/CREDITS.md).
