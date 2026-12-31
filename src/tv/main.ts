import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource/bagel-fat-one/latin-ext-400.css';
import '@fontsource-variable/rubik/index.css';
import './tv.css';
import type {
  GameDef,
  InputMsg,
  LeaderCmd,
  MatchRecord,
  Player,
  SeatInfo,
  ShellState,
  Tell,
  UpdateOffer,
} from '../shared/types';
import { BOT_NAMES, css, onColor, SEATS, shapeSvg } from '../shared/look';
import { GAMES } from '../games/index';
import { Inputs } from './inputs';
import { award, Round, STEP } from './round';
import { Lobby, Podium } from './lobby';
import { Stage } from './kit/stage';
import { sound } from './kit/audio';
const $ = (s: string, r: ParentNode = document) => r.querySelector(s) as HTMLElement;
const html = (cls: string, inner: string) => {
  const e = document.createElement('div');
  e.className = cls;
  e.innerHTML = inner;
  return e;
};
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const ui = $('#ui'),
  stage = new Stage($('#stage') as HTMLCanvasElement),
  inputs = new Inputs(),
  q = new URLSearchParams(location.search);
let seats: SeatInfo[] = [],
  leader = '',
  bots = 3,
  pick = 0,
  paused = false,
  view: { frame(dt: number): void } | null = null,
  round: Round | null = null,
  record: MatchRecord | null = null,
  ws: WebSocket | null = null,
  live = false,
  host = { url: '', code: '', qr: '' },
  update: UpdateOffer | null = null;
let shell: ShellState = {
  screen: 'lobby',
  paused: false,
  bots,
  game: GAMES[0]!.id,
  games: GAMES.map(g => ({
    id: g.id,
    title: g.title,
    blurb: g.blurb,
    min: g.min,
    max: g.max,
    pad: g.pad,
    padText: g.padText,
  })),
  roster: [],
  line: '',
};
const send = (o: unknown) => {
  if (ws?.readyState === 1) ws.send(JSON.stringify(o));
};
const push = (p: Partial<ShellState>) => {
  shell = { ...shell, ...p, paused, bots, game: GAMES[pick]!.id };
  send({ t: 'shell', s: shell });
};

/* ---- time: every wait stops while paused ---- */
class Quit extends Error {}
let waits: { left: number; skip: boolean; tick?: (left: number) => void; ok(): void; no(e: Error): void }[] = [];
const wait = (s: number, skip = false, tick?: (left: number) => void) =>
  new Promise<void>((ok, no) => waits.push({ left: s, skip, tick, ok, no }));
const skip = () => {
  for (const w of waits) if (w.skip) w.left = 0;
};
let startLobby: (() => void) | null = null,
  afterPodium: ((again: boolean) => void) | null = null,
  acc = 0,
  prev = performance.now(),
  frames = 0,
  slow = 0;
function tick(now: number) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, (now - prev) / 1000);
  prev = now;
  frames++;
  if (dt > 0.025) slow++;
  if (!paused) {
    acc = Math.min(acc + dt, STEP * 6);
    while (acc >= STEP) {
      acc -= STEP;
      try {
        round?.step(now);
      } catch (e) {
        console.error(e);
      }
    }
    for (const w of [...waits]) {
      w.left -= dt;
      w.tick?.(w.left);
      if (w.left <= 0) {
        waits = waits.filter(x => x !== w);
        w.ok();
      }
    }
  }
  try {
    view?.frame(paused ? 0 : dt);
  } catch (e) {
    console.error(e);
  }
}
/** Only a pause the TV made by itself (`why`) may end by itself. */
let auto = false;
function setPaused(on: boolean, why = '') {
  if (paused === on || (on && !round)) return;
  paused = on;
  auto = on && !!why;
  sound.duck(on);
  $('.pause')?.remove();
  if (on)
    ui.append(html('pause', `<div><b>Paused</b><p>${esc(why || 'The host can carry on from their phone.')}</p></div>`));
  push({});
}

/* ---- lobby ---- */
const drawn = new WeakMap<HTMLElement, string>(),
  put = (e: HTMLElement, h: string) => {
    if (drawn.get(e) !== h) {
      drawn.set(e, h);
      e.innerHTML = h;
    }
  },
  where = () => host.url.replace('http://', '');
const posters = () =>
  GAMES.map(
    (g, i) =>
      `<div class="poster ${i === pick ? 'on' : ''}" data-g="${g.id}"><img src="/covers/${g.id}.jpg" alt="" onerror="this.remove()"><b>${g.title}</b></div>`,
  ).join('');
function drawLobby() {
  const box = $('.lobby');
  if (!box) return;
  const g = GAMES[pick]!,
    humans = seats.length,
    lead = seats.find(s => s.id === leader);
  put($('.shelf', box), posters());
  put(
    $('.about', box),
    `<p>${g.blurb}</p><p>${g.min} to ${g.max} players, ${bots ? `computer fills up to ${Math.min(g.max, Math.max(g.min, humans + bots))}` : 'no computer players'}</p>`,
  );
  put(
    $('.join', box),
    host.url
      ? `<div class="qr">${host.qr}</div><div class="how"><h1>Sofa Party</h1><p>Scan with your phone camera on the same <span class="nb">Wi-Fi</span>, or open</p><p class="addr"><span>${esc(where())}</span><span>Code ${esc(host.code)}</span></p></div>`
      : `<div class="how"><h1>Sofa Party</h1><p>${live ? 'No Wi-Fi found. Connect this computer to your home network.' : 'Starting up'}</p></div>`,
  );
  $('.say', box).textContent = !humans
    ? 'The first person to join picks the game'
    : lead
      ? update && !update.opened
        ? `There is an update on ${lead.name}'s phone`
        : `${lead.name} picks the game`
      : '';
}
/** A message in the lobby that goes away by itself. */
function toast(title: string, text: string) {
  $('.toast')?.remove();
  const t = html('toast', `<b>${esc(title)}</b><p>${esc(text)}</p>`);
  document.body.append(t);
  setTimeout(() => t.remove(), 14000);
}
let welcomed = false;
async function lobby(l: Lobby) {
  round = null;
  view = l;
  inputs.clearPresses();
  ui.replaceChildren(
    html(
      'lobby',
      '<div class="join"></div><div class="games"><div class="shelf"></div><div class="about"></div><div class="say"></div></div>',
    ),
  );
  drawLobby();
  sound.music('music_lobby');
  if (!seats.length && !welcomed) {
    welcomed = true;
    setTimeout(() => sound.say('v_welcome'), 1200);
  }
  push({ screen: 'lobby', roster: [], line: '', table: undefined });
  await new Promise<void>(ok => (startLobby = ok));
  startLobby = null;
  $('.toast')?.remove();
}
/* ---- match ---- */
function makeRoster(def: GameDef, played: Map<string, number>): Player[] {
  const humans = seats
      .slice()
      .sort(
        (a, b) =>
          Number(b.connected) - Number(a.connected) ||
          (played.get(a.id) ?? 0) - (played.get(b.id) ?? 0) ||
          a.seat - b.seat,
      )
      .slice(0, def.max)
      .sort((a, b) => a.seat - b.seat),
    used = new Set(humans.map(h => h.seat)),
    out: Player[] = humans.map(h => ({
      id: h.id,
      seat: h.seat,
      name: h.name,
      face: h.face,
      color: SEATS[h.seat]!.hex,
      css: css(SEATS[h.seat]!.hex),
      bot: false,
      away: !h.connected,
    }));
  const total = Math.min(def.max, Math.max(def.min, humans.length + bots));
  for (let s = 0; s < 8 && out.length < total; s++)
    if (!used.has(s))
      out.push({
        id: `bot-${s}`,
        seat: s,
        name: BOT_NAMES[s]!,
        face: (s * 3 + 1) % 8,
        color: SEATS[s]!.hex,
        css: css(SEATS[s]!.hex),
        bot: true,
        away: false,
      });
  return out;
}
const padArt: Record<string, string> = {
  aim: '<svg viewBox="0 0 120 200"><rect x="6" y="6" width="108" height="188" rx="18"/><circle class="a" cx="60" cy="130" r="15"/><path class="b" d="M60 108V52M42 70l18-20 18 20"/></svg>',
  halves:
    '<svg viewBox="0 0 120 200"><rect x="6" y="6" width="108" height="188" rx="18"/><path class="b" d="M60 24V176M42 82L24 100l18 18M78 82l18 18-18 18"/></svg>',
  steer:
    '<svg viewBox="0 0 120 200"><rect x="6" y="6" width="108" height="188" rx="18"/><circle class="b" cx="40" cy="110" r="22"/><circle class="a" cx="48" cy="98" r="10"/><circle class="a" cx="90" cy="110" r="17"/></svg>',
};
async function match(def: GameDef) {
  const startedAt = Date.now(),
    total = new Map<string, number>(),
    known = new Map<string, Player>(),
    played = new Map<string, number>();
  let rounds = def.rounds;
  for (let n = 1; n <= rounds; n++) {
    const players = makeRoster(def, played);
    for (const p of players) {
      played.set(p.id, (played.get(p.id) ?? 0) + 1);
      known.set(p.id, p);
      if (!total.has(p.id)) total.set(p.id, 0);
    }
    ui.replaceChildren();
    const r = new Round({
      stage,
      def,
      players,
      round: n,
      rounds,
      inputs,
      seed: (Date.now() ^ (n * 7919)) >>> 0,
      ui,
      tell: (id, v) => send({ t: 'tell', id, v }),
    });
    round = r;
    view = r;
    sound.music(def.music);
    try {
      if (n === 1) {
        const c = html(
          'intro',
          `<h2>${def.title}</h2><div class="rules"><div class="phone">${padArt[def.pad]}</div><ol>${def.howTo.map(h => `<li>${h}</li>`).join('')}</ol></div><p class="soon"></p>`,
        );
        ui.append(c);
        if (def.voice) sound.say(def.voice);
        push({ screen: 'intro', roster: players.map(p => p.id), line: '', table: undefined });
        await wait(9, true, l => {
          $('.soon', c).textContent = `Starting in ${Math.max(1, Math.ceil(l))}`;
        });
        c.remove();
      } else if (n === rounds) sound.say('v_final');
      r.phase = 'count';
      push({
        screen: 'play',
        roster: players.map(p => p.id),
        line: rounds > 1 ? `Round ${n} of ${rounds}` : '',
        turn: Date.now(),
        table: undefined,
      });
      const cd = html('count', '');
      ui.append(cd);
      if (n > 1) {
        cd.className = 'count small';
        cd.textContent = n === rounds ? 'Final round' : `Round ${n}`;
        await wait(1.3);
        cd.className = 'count';
      }
      for (const [k, v] of [
        ['3', 'v_three'],
        ['2', 'v_two'],
        ['1', 'v_one'],
      ] as const) {
        cd.innerHTML = `<b>${k}</b>`;
        sound.sfx('count_tick');
        sound.say(v);
        await wait(0.8);
      }
      cd.innerHTML = '<b>Go!</b>';
      sound.sfx('count_go');
      sound.say('v_go');
      r.begin();
      setTimeout(() => cd.remove(), 650);
      await new Promise<void>((ok, no) => {
        const w = {
          left: 1e9,
          skip: false,
          ok,
          no,
          tick: () => {
            if (r.order) w.left = 0;
          },
        };
        waits.push(w);
      });
      await wait(2.4);
      const won = award(r.order!);
      for (const [id, a] of won) total.set(id, total.get(id)! + a.points);
      const table = [...total]
        .filter(([id]) => !known.get(id)!.bot || players.some(p => p.id === id))
        .map(([id, points]) => ({
          id,
          points,
          gain: won.get(id)?.points ?? 0,
          name: known.get(id)!.name,
          seat: known.get(id)!.seat,
        }))
        .sort((a, b) => b.points - a.points);
      if (n < rounds) {
        r.hud.root.remove();
        ui.append(scoreCard(`After round ${n} of ${rounds}`, table));
        push({ screen: 'scores', table, line: `Round ${n + 1} is next` });
        await wait(5.5, true);
      } else {
        const places = table.map(x => 1 + table.filter(y => y.points > x.points).length);
        record = {
          id: crypto.randomUUID(),
          game: def.id,
          startedAt,
          endedAt: Date.now(),
          results: table.map((x, i) => ({
            playerId: known.get(x.id)!.bot ? null : x.id,
            name: x.name,
            bot: known.get(x.id)!.bot,
            place: places[i]!,
            points: x.points,
          })),
        };
        send({ t: 'match', m: record });
        r.dispose();
        round = null;
        const p = new Podium(
          stage,
          table.map((x, i) => ({ seat: x.seat, face: known.get(x.id)!.face, name: x.name, place: places[i]! })),
        );
        view = p;
        const champs = table.filter((_, i) => places[i] === 1);
        ui.replaceChildren(
          html(
            'final',
            `<h2>${champs.length > 1 ? "It's a draw!" : `${esc(champs[0]!.name)} wins!`}</h2><p>${esc(def.title)}</p>`,
          ),
          scoreCard('', table, 'side'),
        );
        sound.music(null);
        sound.sfx('win_fanfare');
        sound.sfx('crowd_cheer', { volume: 0.7 });
        setTimeout(() => sound.say(champs.length > 1 ? 'v_draw' : 'v_winner'), 1200);
        push({ screen: 'podium', table, line: def.title });
        const again = await Promise.race([new Promise<boolean>(ok => (afterPodium = ok)), wait(45).then(() => false)]);
        afterPodium = null;
        waits = [];
        p.dispose();
        return again;
      }
    } finally {
      if (round === r) {
        r.dispose();
        round = null;
      }
    }
  }
  return false;
}
function scoreCard(title: string, t: NonNullable<ShellState['table']>, cls = '') {
  sound.sfx('points_tick');
  return html(
    `scores ${cls}`,
    `${title ? `<h2>${title}</h2>` : ''}<ol>${t.map((r, i) => `<li style="--c:${css(SEATS[r.seat]!.hex)};--t:${onColor(r.seat)};--d:${i * 70}ms"><i>${shapeSvg(r.seat)}</i><b>${esc(r.name)}</b>${cls ? '' : `<em>+${r.gain}</em>`}<strong>${r.points}</strong></li>`).join('')}</ol>`,
  );
}
async function session() {
  let again: GameDef | null = null;
  for (;;) {
    const l = new Lobby(stage);
    l.setSeats(seats);
    lobbyScene = l;
    if (!again) await lobby(l);
    lobbyScene = null;
    l.dispose();
    const def: GameDef = GAMES[pick]!;
    try {
      again = (await match(def)) ? def : null;
    } catch (e) {
      again = null;
      if (!(e instanceof Quit)) console.error(e);
    }
    setPaused(false);
    waits = [];
  }
}
let lobbyScene: Lobby | null = null;

/* ---- commands from the host's phone, or the keyboard ---- */
function command(c: LeaderCmd, v?: unknown) {
  if (c === 'pick') {
    const i = GAMES.findIndex(g => g.id === v);
    if (i >= 0 && startLobby) {
      pick = i;
      sound.sfx('ui_move');
      drawLobby();
      push({});
    }
  } else if (c === 'bots') {
    if (startLobby) {
      bots = Math.max(0, Math.min(7, Number(v) || 0));
      drawLobby();
      push({});
    }
  } else if (c === 'start') {
    if (startLobby && seats.length) {
      sound.sfx('ui_pick');
      startLobby();
    } else afterPodium?.(true);
  } else if (c === 'next') skip();
  else if (c === 'pause') setPaused(true);
  else if (c === 'resume') setPaused(false);
  else if (c === 'quit') {
    if (afterPodium) afterPodium(false);
    else if (!startLobby) {
      const w = waits;
      waits = [];
      paused && setPaused(false);
      for (const x of w) x.no(new Quit());
    }
  }
}
addEventListener('keydown', e => {
  // The developer view has its own keys: there, space is the action button and must not also pause.
  if (e.repeat || q.has('dev')) return;
  if (e.key === 'ArrowRight') command('pick', GAMES[(pick + 1) % GAMES.length]!.id);
  else if (e.key === 'ArrowLeft') command('pick', GAMES[(pick + GAMES.length - 1) % GAMES.length]!.id);
  else if (e.key === 'Enter') startLobby || afterPodium ? command('start') : command('next');
  else if (e.key === ' ') command(paused ? 'resume' : 'pause');
  else if (e.key === 'Escape') command('quit');
  else if (e.key === 'd') meter();
});
function meter() {
  const old = $('.meter');
  if (old) {
    old.remove();
    return;
  }
  const m = html('meter', '');
  document.body.append(m);
  let f = frames,
    s = slow;
  const id = setInterval(() => {
    if (!m.isConnected) return clearInterval(id);
    m.textContent =
      `${frames - f} fps, ${slow - s} slow\n` +
      seats.map(x => `${x.name}: ${x.rtt} ms${x.connected ? '' : ' (away)'}`).join('\n');
    f = frames;
    s = slow;
  }, 1000);
}

/* ---- server link ---- */
let lost = false;
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws?role=tv`);
  ws.onopen = () => {
    live = true;
    if (lost) {
      lost = false;
      setPaused(false);
    }
    push({});
    if (record) send({ t: 'match', m: record });
  };
  ws.onclose = e => {
    live = false;
    if (e.code === 4001) {
      ui.replaceChildren(
        html('pause', '<div><b>Opened in another window</b><p>This window has stopped. Use the newer one.</p></div>'),
      );
      view = null;
      paused = true;
      sound.music(null);
      return;
    }
    if (!paused) {
      lost = true;
      setPaused(true, 'Lost the connection to the game server. Trying again.');
    }
    setTimeout(connect, 800);
  };
  ws.onmessage = e => {
    const m = JSON.parse(e.data as string);
    if (m.t === 'i') inputs.receive(m.id, m as InputMsg, performance.now());
    else if (m.t === 'seats') {
      const was = seats;
      seats = m.seats;
      leader = m.leader;
      for (const p of roundPlayers()) {
        const s = seats.find(x => x.id === p.id);
        if (!p.bot) p.away = !s?.connected;
      }
      lobbyScene?.setSeats(seats);
      drawLobby();
      if (round && was.some(s => s.connected) && !seats.some(s => s.connected))
        setPaused(true, `Everyone left. Pick up a phone to carry on, or open ${where()} with code ${host.code}.`);
      else if (paused && auto && !was.some(s => s.connected) && seats.some(s => s.connected)) setPaused(false);
    } else if (m.t === 'host') {
      host = m;
      drawLobby();
    } else if (m.t === 'update') {
      update = m.o;
      drawLobby();
    } else if (m.t === 'updating') {
      sound.music(null);
      ui.append(
        html(
          'pause',
          '<div><b>Updating Sofa Party</b><p>Keep your phones open. The game comes back by itself in a few seconds.</p></div>',
        ),
      );
    } else if (m.t === 'notice') toast(m.title, m.text);
    else if (m.t === 'cmd') command(m.c, m.v);
    else if (m.t === 'wave') lobbyScene?.cheer(m.id);
  };
}
const roundPlayers = () => (round ? (round as unknown as { o: { players: Player[] } }).o.players : []);

/* ---- developer view: /tv?dev=<game>&bots=6&seed=1&round=1 runs one game with no server. Arrow keys + space drive the first player when &me=1 ---- */
function devPlayers(def: GameDef, n: number, me: boolean): Player[] {
  return Array.from({ length: Math.min(def.max, n) }, (_, s) => ({
    id: `p${s}`,
    seat: s,
    name: BOT_NAMES[s]!,
    face: s,
    color: SEATS[s]!.hex,
    css: css(SEATS[s]!.hex),
    bot: !(me && s === 0),
    away: false,
  }));
}
function simulate(id: string, o: { bots?: number; seed?: number; round?: number; max?: number } = {}) {
  const def = GAMES.find(g => g.id === id)!,
    players = devPlayers(def, o.bots ?? 6, false),
    box = document.createElement('div'),
    r = new Round({
      stage,
      def,
      players,
      round: o.round ?? 1,
      rounds: def.rounds,
      inputs: new Inputs(),
      seed: o.seed ?? 1,
      ui: box,
      quiet: true,
      tell() {},
    });
  r.begin();
  const t0 = performance.now();
  let n = 0,
    worst = 0;
  while (!r.order && r.time < (o.max ?? 300)) {
    const a = performance.now();
    r.step(n * 16.7);
    worst = Math.max(worst, performance.now() - a);
    n++;
  }
  for (let i = 0; i < 120; i++) r.step((n + i) * 16.7);
  const res = {
    order: r.order,
    seconds: +r.time.toFixed(2),
    errors: r.errors,
    msPerStep: +((performance.now() - t0) / n).toFixed(3),
    worstStep: +worst.toFixed(1),
  };
  r.dispose();
  return res;
}
async function dev(id: string) {
  const def = GAMES.find(g => g.id === id)!,
    me = q.has('me'),
    keys = new Set<string>();
  let taps = 0,
    shots = 0,
    n = 0,
    ax = 0,
    ay = 0;
  addEventListener('keydown', e => {
    if (!e.repeat) {
      keys.add(e.key);
      if (e.key === ' ') {
        taps++;
        shots++;
      }
    }
  });
  addEventListener('keyup', e => keys.delete(e.key));
  if (me)
    setInterval(() => {
      const x = +keys.has('ArrowRight') - +keys.has('ArrowLeft'),
        y = +keys.has('ArrowDown') - +keys.has('ArrowUp'),
        m = Math.hypot(x, y) || 1;
      if (x || y) {
        ax = x / m;
        ay = y / m;
      }
      inputs.receive(
        'p0',
        {
          t: 'i',
          e: 1,
          n: n++,
          x: x / m,
          y: y / m,
          h: x || y ? 1 : 0,
          l: x < 0 || y > 0 ? 1 : 0,
          r: x > 0 || y > 0 ? 1 : 0,
          a: taps,
          s: shots,
          sx: ax,
          sy: ay,
        },
        performance.now(),
      );
    }, 16);
  for (let k = Number(q.get('round') ?? 1), seed = Number(q.get('seed') ?? 1); ; seed++) {
    ui.replaceChildren();
    const r = new Round({
      stage,
      def,
      players: devPlayers(def, Number(q.get('bots') ?? 6), me),
      round: k,
      rounds: def.rounds,
      inputs,
      seed,
      ui,
      tell() {},
    });
    round = r;
    view = r;
    sound.music(def.music);
    await wait(Number(q.get('intro') ?? 1));
    r.phase = 'count';
    await wait(0.5);
    r.begin();
    await new Promise<void>((ok, no) => {
      const w = {
        left: 1e9,
        skip: false,
        ok,
        no,
        tick: () => {
          if (r.order) w.left = 0;
        },
      };
      waits.push(w);
    });
    await wait(3);
    round = null;
    r.dispose();
    k = (k % def.rounds) + 1;
  }
}
Object.assign(window, {
  sofa: {
    simulate,
    command,
    limit: (max: number) => {
      GAMES[pick]!.max = max;
    },
    tell: (id: string, v: Tell) => send({ t: 'tell', id, v }),
    end: () => round?.end(),
    pad: (id: string) => ({ ...inputs.pad(id) }),
    get shell() {
      return shell;
    },
    get seats() {
      return seats;
    },
    get round() {
      return round ? { phase: round.phase, time: round.time, order: round.order, errors: round.errors } : null;
    },
    get perf() {
      return { frames, slow };
    },
    renderer: stage.renderer,
  },
});
void document.fonts.load('64px "Bagel Fat One"', 'Aä').finally(() => {
  requestAnimationFrame(tick);
  if (q.has('dev')) void dev(q.get('dev')!);
  else {
    connect();
    void session();
    sound.preload([
      'count_tick',
      'count_go',
      'v_three',
      'v_two',
      'v_one',
      'v_go',
      'join',
      'ui_move',
      'ui_pick',
      'bump_soft',
      'bump_hard',
      'dash',
      'splash',
      'crown_grab',
      'stun',
      'boost',
      'shoot',
      'hit',
      'rock_break',
      'pickup',
      'smack',
      'slam',
      'rope',
      'bell',
      'chair',
    ]);
  }
});
