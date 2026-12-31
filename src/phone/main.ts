import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource/bagel-fat-one/latin-ext-400.css';
import '@fontsource-variable/rubik/index.css';
import './phone.css';
import type { InputMsg, LeaderCmd, SeatInfo, ShellState, Tell, UpdateOffer } from '../shared/types';
import { css, drawFace, FACES, onColor, SEATS, shapeSvg } from '../shared/look';
import { mountPad, type PadView } from './pad';
const app = document.querySelector('#app') as HTMLElement,
  q = new URLSearchParams(location.search),
  esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
  del: (k: string) => {
    try {
      localStorage.removeItem(k);
    } catch {
      /* private mode */
    }
  },
};
let shown = '',
  ws: WebSocket | null = null,
  me: { id: string; seat: number; name: string; face: number } | null = null,
  shell: ShellState | null = null,
  seats: SeatInfo[] = [],
  leader = '',
  tell: Tell = {},
  need: { what: 'code' | 'name'; bad?: boolean; known?: { id: string; name: string; face: number }[] } | null = null,
  code = (q.get('k') ?? store.get('sofa-code') ?? '').toUpperCase(),
  rtt = 0,
  face = Math.floor(Math.random() * FACES),
  typed = '',
  editing = false,
  screen = '',
  pad: PadView | null = null,
  lastMsg = 0,
  dead = '',
  retry = 0,
  noTv = false,
  epoch = Date.now(),
  seq = 0,
  menu = false,
  update: UpdateOffer | null = null,
  updating = false,
  asked = 0,
  version: string | undefined;
const send = (o: unknown) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify(o));
  },
  cmd = (c: LeaderCmd, v?: unknown) => {
    send({ t: 'cmd', c, v });
    try {
      navigator.vibrate?.(12);
    } catch {
      /* unsupported */
    }
  };

/* ---- connection ---- */
function connect() {
  clearTimeout(retry);
  if (dead) return;
  const old = ws;
  ws = null;
  lastMsg = Date.now();
  if (old) {
    old.onclose = old.onmessage = null;
    old.close();
  }
  const w = new WebSocket(`ws://${location.host}/ws?role=phone`),
    t0 = Date.now();
  ws = w;
  const giveUp = setTimeout(() => {
    if (w.readyState === 0) {
      w.onclose = null;
      w.close();
      again();
    }
  }, 4000);
  w.onopen = () => {
    clearTimeout(giveUp);
    lastMsg = Date.now();
    epoch = Date.now();
    seq = 0;
    updating = false;
    send({ t: 'hi', token: store.get('sofa-token') ?? undefined, code });
    offline(false);
  };
  w.onclose = e => {
    clearTimeout(giveUp);
    if (ws !== w) return;
    if (e.code === 4001) return stop('Playing in another tab', 'Use the other tab, or carry on here.');
    if (e.code === 4002) return stop('You left the sofa', 'The host removed you from this game.');
    again(Date.now() - t0 < 500 ? 1200 : 300);
  };
  w.onmessage = e => {
    lastMsg = Date.now();
    on(JSON.parse(e.data as string));
  };
}
const again = (ms = 500) => {
  offline(true);
  clearTimeout(retry);
  retry = window.setTimeout(connect, ms);
};
function stop(title: string, text: string) {
  dead = title;
  screen = shown = '';
  pad?.dispose();
  pad = null;
  app.innerHTML = `<main class="note"><h1>${title}</h1><p>${text}</p><button class="big" id="back">Play here</button></main>`;
  document.getElementById('back')!.onclick = () => {
    dead = '';
    screen = '';
    connect();
  };
}
function offline(on: boolean) {
  let o = document.querySelector('.offline');
  if (!on) {
    o?.remove();
    return;
  }
  if (o) return;
  o = document.createElement('div');
  o.className = 'offline';
  o.setAttribute('role', 'alert');
  o.innerHTML = updating
    ? '<b>Updating Sofa Party</b><p>Keep this page open. You will be back in your seat in a moment.</p>'
    : '<b>Reconnecting</b><p>Stay on the same Wi-Fi as the TV. Your seat is saved.</p>';
  document.body.append(o);
}
function on(m: any) {
  if (m.t === 'q') {
    rtt = Math.round(performance.now() - m.c);
    return;
  }
  if ((m.t === 'you' || m.t === 'need') && m.v) {
    if (m.token) store.set('sofa-token', m.token);
    // The game was updated while this page was open, so this page is the old one.
    if (version && m.v !== version) return location.reload();
    version = m.v;
  }
  if (m.t === 'you') {
    update = null;
    me = m;
    need = null;
    if (m.token) store.set('sofa-token', m.token);
    if (code) store.set('sofa-code', code);
  } else if (m.t === 'need') {
    need = m;
    me = null;
    editing = false;
  } else if (m.t === 'seats') {
    seats = m.seats;
    leader = m.leader;
  } else if (m.t === 'shell') {
    noTv = false;
    if (m.s.screen !== shell?.screen || m.s.turn !== shell?.turn) {
      tell = {};
      menu = false;
    }
    shell = m.s;
    if (m.s.screen !== 'lobby') editing = false;
  } else if (m.t === 'update') {
    update = m.o;
  } else if (m.t === 'updating') {
    updating = true;
    offline(true);
    return;
  } else if (m.t === 'notv') noTv = true;
  else if (m.t === 'full') return stop('The sofa is full', 'Eight people are playing. Wait for someone to leave.');
  else if (m.t === 'tell') {
    tell = { ...tell, ...m.v, buzz: 0, cooldownMs: 0 };
    if (m.v.buzz)
      try {
        navigator.vibrate?.(Math.min(400, m.v.buzz));
      } catch {
        /* unsupported */
      }
    pad?.tell(m.v);
    return;
  } else return;
  render();
}
setInterval(() => {
  if (dead) return;
  if (ws?.readyState === 1) send({ t: 'p', c: performance.now(), rtt });
  if (ws && ws.readyState === 1 && Date.now() - lastMsg > 3500) {
    offline(true);
    connect();
  }
}, 1000);
const wake = () => {
  if (document.visibilityState !== 'visible' || dead) return;
  if (!ws || ws.readyState > 1 || Date.now() - lastMsg > 1500) connect();
};
document.addEventListener('visibilitychange', wake);
addEventListener('pageshow', e => {
  if (e.persisted) connect();
});
addEventListener('online', wake);
addEventListener('focus', wake);
for (const t of ['gesturestart', 'contextmenu', 'dblclick'] as const)
  document.addEventListener(t, e => e.preventDefault());
const input = (s: Omit<InputMsg, 't' | 'e' | 'n'>) => send({ t: 'i', e: epoch, n: seq++, ...s });

/* ---- screens ---- */
const paint = (r: ParentNode) =>
  r.querySelectorAll('canvas[data-face]').forEach(c => {
    const k = c as HTMLCanvasElement;
    k.width = 256;
    k.height = 160;
    drawFace(k.getContext('2d')!, Number(k.dataset.face), (k.dataset.mood as 'happy') ?? 'happy');
  });
const buddy = (seat: number, f: number, mood = 'happy') =>
  `<span class="buddy" style="--c:${css(SEATS[seat]!.hex)}"><canvas data-face="${f}" data-mood="${mood}"></canvas></span>`;
function render() {
  if (dead) return;
  const lead = !!me && me.id === leader,
    playing = !!me && shell?.roster.includes(me.id),
    s =
      need?.what === 'code'
        ? 'code'
        : need || editing
          ? 'name'
          : !me || !shell
            ? 'wait'
            : noTv
              ? 'notv'
              : shell.paused
                ? 'paused'
                : shell.screen === 'play'
                  ? playing
                    ? 'pad'
                    : 'watch'
                  : shell.screen;
  if (s !== 'lobby' || !lead || !update) asked = 0;
  document.body.style.setProperty('--me', me ? css(SEATS[me.seat]!.hex) : '#FFC83D');
  document.body.style.setProperty('--on', me ? onColor(me.seat) : '#2B1740');
  if (s === 'pad') {
    const g = shell!.games.find(x => x.id === shell!.game)!,
      key = `pad ${g.id} ${me!.seat} ${shell!.turn}`;
    if (screen !== key) {
      screen = key;
      shown = s;
      app.innerHTML = '';
      pad?.dispose();
      pad = mountPad(app, g.pad, g.padText, me!, input);
      pad.tell(tell);
    }
    pad!.bar(
      `${shell!.line}`,
      lead
        ? () => {
            cmd('pause');
          }
        : null,
    );
    return;
  }
  pad?.dispose();
  pad = null;
  const key =
    s === 'code' || s === 'name'
      ? `${s}${need?.bad ? 'x' : ''}${editing}`
      : JSON.stringify([s, shell, seats.map(x => [x.id, x.name, x.face, x.connected]), leader, menu, noTv, update]);
  if (key === screen) return;
  const keep = screen.startsWith('name') && s === 'name';
  if (keep) {
    const k = app.querySelector('section');
    if (k) {
      k.innerHTML = known();
      pickKnown();
    }
    return;
  }
  screen = key;
  const had = app.contains(document.activeElement)
      ? [...document.activeElement!.attributes].find(a => a.name === 'id' || a.name.startsWith('data-'))
      : null,
    moved = s !== shown;
  shown = s;
  VIEW[s]!(lead);
  paint(app);
  if (moved) {
    scrollTo(0, 0);
    const h = app.querySelector('h1');
    if (h) {
      h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
  } else if (had) app.querySelector<HTMLElement>(`[${had.name}="${had.value}"]`)?.focus({ preventScroll: true });
}
const click = (sel: string, fn: (el: HTMLElement) => void) =>
  app.querySelectorAll<HTMLElement>(sel).forEach(e => (e.onclick = () => fn(e)));
const known = () =>
    !editing && need?.known?.length
      ? `<h2>Played before?</h2><div class="known">${need.known.map(k => `<button data-as="${k.id}">${esc(k.name)}</button>`).join('')}</div>`
      : '',
  pickKnown = () => click('[data-as]', e => send({ t: 'join', as: e.dataset.as }));
const others = () =>
  `<ul class="crew">${seats.map(p => `<li class="${p.connected ? '' : 'off'}" ${me?.id === leader && p.id !== me?.id ? `data-kick="${p.id}" role="button" tabindex="0" aria-label="Remove ${esc(p.name)}"` : ''}>${buddy(p.seat, p.face)}<span>${esc(p.name)}</span></li>`).join('')}</ul>`;
const table = () => {
  const t = shell!.table ?? [],
    i = t.findIndex(x => x.id === me?.id),
    r = t[i];
  if (!r) return `<h1>Next ${shell!.screen === 'podium' ? 'game' : 'round'} is yours</h1>`;
  const place = 1 + t.filter(x => x.points > r.points).length;
  return `${buddy(me!.seat, me!.face, place === 1 ? 'cheer' : 'happy')}<h1>${place === 1 ? 'You are first' : `You are number ${place}`}</h1><p class="lead">${r.points} points${shell!.screen === 'scores' ? `, ${r.gain} from this round` : ''}</p>`;
};
/** Covers the lobby on the host's phone when there is a newer version. */
const ask = (u: UpdateOffer) => {
  const [title, text, yes, no] = u.opened
    ? [
        'The page is open on the computer',
        'Close Sofa Party there, install the new version and open it again.',
        '',
        'OK',
      ]
    : u.kind === 'ready'
      ? ['New update', 'It takes a few seconds and everyone keeps their seat.', 'Update now', 'Later']
      : ['New version', 'This one is a new download. You install it on the computer.', 'Open on the computer', 'Later'];
  return `<div class="ask" role="dialog" aria-modal="true" aria-labelledby="ask"><div><h2 id="ask">${title}</h2>${u.opened ? '' : `<p class="lead">${esc(u.note)}</p>`}<p>${text}</p>${yes ? `<button class="big" id="yes">${yes}</button>` : ''}<button class="plain" id="later">${no}</button></div></div>`;
};
const VIEW: Record<string, (lead: boolean) => void> = {
  wait() {
    app.innerHTML = '<main class="note"><h1>Sofa Party</h1><p>Connecting to the TV</p></main>';
  },
  notv() {
    app.innerHTML =
      '<main class="note"><h1>The TV screen is closed</h1><p>Open Sofa Party on the computer again. You will carry on from here.</p></main>';
  },
  watch(lead) {
    const last = /^Round (\d+) of \1$/.test(shell!.line);
    app.innerHTML = `<main class="note me"><h1>You are in next ${last ? 'game' : 'round'}</h1><p>Watch the TV. ${last ? 'This is the last round.' : 'You join as soon as this round ends.'}</p>${lead ? '<button class="big" id="hold">Pause</button>' : ''}</main>`;
    click('#hold', () => cmd('pause'));
  },
  code() {
    app.innerHTML = `<main class="form"><h1>Sofa Party</h1><form><label for="c">Code on the TV</label><input id="c" maxlength="4" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" inputmode="text">${need?.bad ? '<p class="err" role="alert">That code is not right. Check the four letters on the TV.</p>' : ''}<button class="big">Continue</button></form></main>`;
    const f = app.querySelector('form')!,
      i = app.querySelector('input')!;
    f.onsubmit = e => {
      e.preventDefault();
      code = i.value.trim().toUpperCase();
      if (code.length === 4) send({ t: 'code', code });
      else i.focus();
    };
  },
  name() {
    if (editing && me) {
      typed = me.name;
      face = me.face;
    }
    app.innerHTML = `<main class="form"><h1>${editing ? 'Change your look' : 'Take a seat'}</h1><form><label for="n">Your name</label><input id="n" maxlength="12" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" value="${esc(typed)}"><fieldset><legend>Your face</legend><div class="faces">${Array.from({ length: FACES }, (_, i) => `<button type="button" data-f="${i}" aria-label="Face ${i + 1}" aria-pressed="${i === face}">${buddy(me?.seat ?? i, i)}</button>`).join('')}</div></fieldset><p class="err" role="alert" hidden>Type a name first.</p><button class="big">${editing ? 'Save' : 'Sit down'}</button></form><section>${known()}</section></main>`;
    const i = app.querySelector('input')!;
    i.oninput = () => (typed = i.value);
    click('[data-f]', e => {
      face = Number(e.dataset.f);
      app.querySelectorAll('[data-f]').forEach(b => b.setAttribute('aria-pressed', String(b === e)));
    });
    pickKnown();
    app.querySelector('form')!.onsubmit = e => {
      e.preventDefault();
      if (!i.value.trim()) {
        (app.querySelector('.err') as HTMLElement).hidden = false;
        i.focus();
        return;
      }
      i.blur();
      send({ t: 'join', name: i.value, face });
      if (editing) {
        editing = false;
        screen = '';
      }
    };
  },
  lobby(lead) {
    const s = shell!,
      g = s.games.find(x => x.id === s.game)!,
      n = seats.length,
      tot = Math.min(g.max, Math.max(g.min, n + s.bots));
    app.innerHTML = `<main class="lobby"><header><button class="who" aria-label="Change your name or face">${buddy(me!.seat, me!.face)}<span>${esc(me!.name)}<small>Tap to change</small></span></button><i class="sh">${shapeSvg(me!.seat, css(SEATS[me!.seat]!.hex))}</i></header>
    ${lead ? `<h1>Pick a game</h1><div class="pick">${s.games.map(x => `<button data-g="${x.id}" aria-pressed="${x.id === s.game}"><b>${x.title}</b><span>${x.blurb}</span></button>`).join('')}</div><div class="step"><span>Computer players<small>${tot} in the game</small></span><button data-b="-1" aria-label="Fewer computer players" ${tot > Math.max(g.min, n) ? '' : 'disabled'}>−</button><output>${Math.max(0, tot - Math.min(n, g.max))}</output><button data-b="1" aria-label="More computer players" ${tot < g.max ? '' : 'disabled'}>+</button></div><button class="big" id="go">Start ${g.title}</button>` : `<h1>${esc(seats.find(x => x.id === leader)?.name ?? 'The host')} is picking a game</h1><p class="lead">${g.title} is selected.</p><button class="big soft" id="wave">Jump on the sofa</button>`}${others()}</main>${lead && update ? ask(update) : ''}`;
    if (lead && update) {
      asked ||= Date.now();
      // The popup can appear under a finger that was on its way to another button.
      const sure = (c: LeaderCmd) => () => Date.now() - asked > 600 && cmd(c);
      click('#yes', sure('update'));
      click('#later', sure('later'));
      app.querySelector('main')!.inert = true;
    }
    click('.who', () => {
      editing = true;
      screen = '';
      render();
    });
    click('[data-g]', e => cmd('pick', e.dataset.g));
    click('[data-b]', e => cmd('bots', Math.max(0, tot - n) + Number(e.dataset.b)));
    click('#go', () => cmd('start'));
    click('#wave', () => send({ t: 'wave' }));
    click('[data-kick]', e => {
      if (e.classList.toggle('sure')) {
        e.querySelector('span:last-child')!.textContent = 'Remove?';
        setTimeout(() => {
          if (e.isConnected) {
            screen = '';
            render();
          }
        }, 2500);
      } else cmd('kick', e.dataset.kick);
    });
  },
  intro(lead) {
    const g = shell!.games.find(x => x.id === shell!.game)!;
    app.innerHTML = `<main class="note me">${buddy(me!.seat, me!.face)}<h1>${g.title}</h1><p>${g.padText.main}${g.padText.action ? `, tap to ${g.padText.action.toLowerCase()}` : ''}. Watch the TV.</p>${lead ? '<button class="big" id="skip">Skip the rules</button>' : ''}</main>`;
    click('#skip', () => cmd('next'));
  },
  scores(lead) {
    app.innerHTML = `<main class="note me">${table()}<p>${esc(shell!.line)}</p>${lead ? '<button class="big" id="skip">Next round</button><button class="plain" id="quit">End this game</button>' : ''}</main>`;
    click('#skip', () => cmd('next'));
    click('#quit', () => cmd('quit'));
  },
  podium(lead) {
    app.innerHTML = `<main class="note me">${table()}${lead ? '<button class="big" id="again">Play again</button><button class="plain" id="quit">Back to the sofa</button>' : '<p>The host picks what is next.</p>'}</main>`;
    click('#again', () => cmd('start'));
    click('#quit', () => cmd('quit'));
  },
  paused(lead) {
    app.innerHTML = `<main class="note me"><h1>Paused</h1>${lead ? '<button class="big" id="res">Carry on</button><button class="plain" id="quit">End this game</button>' : '<p>The host can carry on when everyone is ready.</p>'}</main>`;
    click('#res', () => cmd('resume'));
    click('#quit', () => cmd('quit'));
  },
};
VIEW.wait!(false);
connect();
Object.assign(window, {
  sofaPhone: {
    get me() {
      return me;
    },
    get rtt() {
      return rtt;
    },
    get screen() {
      return screen;
    },
  },
});
