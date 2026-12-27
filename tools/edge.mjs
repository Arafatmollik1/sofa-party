// Awkward moments, headless, under a minute: node --experimental-sqlite tools/edge.mjs <port> <outDir> <dist> <data>
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import http from 'node:http';
import net from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { launch, slow, tvView, watch } from './browser.mjs';
const [port, out, dist, data] = process.argv.slice(2),
  ip = Object.values(networkInterfaces())
    .flat()
    .find(a => a.family === 'IPv4' && !a.internal).address,
  nap = ms => new Promise(r => setTimeout(r, ms));
const ok = (n, v) => {
    console.log(`${v ? 'ok  ' : 'FAIL'} ${n}`);
    if (!v) process.exitCode = 1;
  },
  until = async (f, ms = 4000) => {
    for (const t = Date.now(); Date.now() - t < slow(ms); await nap(40)) if (await f()) return true;
    return false;
  };
let srv;
const up = async dir => {
    srv = spawn('node', ['--experimental-sqlite', '--no-warnings', '--import', 'tsx', 'server/index.ts'], {
      env: { ...process.env, PORT: port, DIST: dist, DATA: `${data}/${dir}` },
      stdio: 'ignore',
    });
    await until(() => page().then(c => c === 200), 6000);
  },
  down = async () => {
    srv.kill('SIGKILL');
    await nap(150);
  };
const page = () =>
  new Promise(r =>
    http
      .get({ host: ip, port, path: '/play' }, x => {
        x.resume();
        r(x.statusCode);
      })
      .on('error', () => r(0)),
  );
/* A phone or TV without a browser. */
const link = (role = 'phone') =>
  new Promise((done, no) => {
    const h = role === 'tv' ? 'localhost' : ip,
      w = new WebSocket(`ws://${h}:${port}/ws?role=${role}`, { origin: `http://${h}:${port}` });
    w.last = {};
    w.tx = o => w.readyState === 1 && w.send(JSON.stringify(o));
    w.on('message', d => {
      const m = JSON.parse(String(d));
      w.last[m.t] = m;
    });
    w.on('error', no);
    const id = setInterval(() => w.tx({ t: 'p', c: 1, rtt: 5 }), 900);
    w.on('close', () => clearInterval(id));
    w.on('open', () => done(w));
  });
const guest = async (code, name, token) => {
  const w = await link();
  w.tx({ t: 'hi', code, token });
  await until(() => w.last.you || w.last.need);
  if (!token) {
    w.tx({ t: 'join', name, face: 3 });
    await until(() => w.last.you);
  }
  await until(() => w.last.seats);
  w.token = w.last.you?.token ?? token;
  w.id = w.last.you?.id;
  return w;
};
const row = (w, id) => w.last.seats.seats.find(s => s.id === id);

/* ---- server ---- */
await up('a');
{
  const s = net.connect(+port, '127.0.0.1');
  s.on('error', () => {});
  s.write(`GET // HTTP/1.1\r\nHost: localhost:${port}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
  await nap(300);
  s.destroy();
  ok('a broken request does not stop the server', (await page()) === 200);
  if (srv.exitCode !== null) await up('a');
}
let tv = await link('tv');
await until(() => tv.last.host);
const code = tv.last.host.code;
let a = await guest(code, 'Aino'),
  b = await guest(code, 'Leo'),
  c = await guest(code, 'Mummo');
tv.tx({
  t: 'shell',
  s: { screen: 'play', paused: false, roster: [a.id], line: 'Round 1 of 3', games: [], bots: 0, game: '' },
});
tv.tx({ t: 'tell', id: a.id, v: { mood: 'out' } });
tv.tx({ t: 'tell', id: a.id, v: { note: 'Throw snow' } });
await nap(80);
a.close();
await nap(120);
a = await guest(code, 'Aino', a.token);
ok('the host reloads and is still the host', a.last.seats.leader === a.id);
await until(() => a.last.tell);
ok('a reload keeps the grey pad and its note', a.last.tell?.v.mood === 'out' && a.last.tell.v.note === 'Throw snow');
await nap(1100);
await down();
await up('a');
c = await guest(code, 'Mummo', c.token);
b = await guest(code, 'Leo', b.token);
a = await guest(code, 'Aino', a.token);
await nap(100);
ok(
  'a server restart keeps seats and host',
  row(a, a.id).seat === 0 && row(a, b.id).seat === 1 && row(a, c.id).seat === 2 && a.last.seats.leader === a.id,
);
c.close();
await nap(100);
{
  const w = await link();
  w.tx({ t: 'hi', code });
  await until(() => w.last.need);
  w.tx({ t: 'join', as: c.id });
  w.tx({ t: 'join', as: c.id });
  await nap(200);
  ok('a double tap on "Played before?" keeps the face', w.last.you?.face === 3);
  w.close();
}
tv = await link('tv');
tv.tx({ t: 'shell', s: { screen: 'lobby', paused: false, roster: [], line: '', games: [], bots: 0, game: '' } });
await nap(80);
tv.close();
await nap(80);
b.close();
b = await guest(code, 'Leo', b.token);
await nap(80);
ok('a phone that joins without a TV is told so', !!b.last.notv);
a.close();
b.close();
await down();

/* ---- TV and phone pages ---- */
await up('b');
const br = await launch(),
  t = await br.newPage(tvView(960, 540)),
  errs = [watch(t, 'tv')];
t.setDefaultTimeout(slow(8000));
await t.goto(`http://localhost:${port}/tv`);
await t.waitForSelector('.qr svg');
const k = (await t.textContent('.addr span:last-child')).replace('Code ', '').trim(),
  sofa = f => t.evaluate(f);
const ctx = await br.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }),
  p = await ctx.newPage();
p.setDefaultTimeout(slow(8000));
errs.push(watch(p, 'phone'));
await p.addInitScript(() => {
  const W = window.WebSocket;
  let now = null,
    off = false;
  window.WebSocket = class extends W {
    constructor(u) {
      super(off ? 'ws://127.0.0.1:1/' : u);
      now = this;
    }
  };
  window.wifi = on => {
    off = !on;
    if (off) now.close();
  };
});
const wifi = on => p.evaluate(v => window.wifi(v), on);
await p.goto(`http://${ip}:${port}/play?k=${k}`);
await p.fill('#n', 'Aino');
await p.locator('button.big').tap();
await p.waitForSelector('#go');
const me = await p.evaluate(() => window.sofaPhone.me.id);
let g = await guest(k, 'Leo');
await sofa(() => {
  window.poster = document.querySelector('.poster');
});
await nap(1300);
ok('the lobby is not redrawn while nothing changes', await sofa(() => window.poster.isConnected));
await p.locator('.who').tap();
await p.fill('#n', 'Aino K');
await wifi(false);
await p.waitForSelector('.offline');
await wifi(true);
await p.waitForSelector('.offline', { state: 'detached' });
await nap(300);
ok('typing survives a Wi-Fi drop', await p.evaluate(() => document.querySelector('#n')?.value === 'Aino K'));
await sofa(() => {
  window.sofa.command('pick', 'rock-shootout');
  window.sofa.command('start');
});
await nap(300);
ok('the name form closes when a game starts', !(await p.$('#n')));
await sofa(() => window.sofa.command('pause'));
await nap(250);
const res = await p.isVisible('#res');
ok('paused during the rules: the host can carry on', res);
if (res) await p.locator('#res').tap();
else await sofa(() => window.sofa.command('resume'));
await nap(150);
await sofa(() => window.sofa.command('next'));
await p.waitForSelector('.pad.steer');
await t.waitForFunction(() => window.sofa.round?.phase === 'play');
const box = await p.locator('.zone').boundingBox(),
  cdp = await ctx.newCDPSession(p),
  touch = (type, x) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x === undefined ? [] : [{ x: box.x + box.width * x, y: box.y + 200, id: 0 }],
    }),
  pad = () => t.evaluate(id => window.sofa.pad(id), me);
await touch('touchStart', 0.2);
await nap(60);
await touch('touchEnd');
await touch('touchStart', 0.8);
await nap(250);
const held = await pad();
ok('holding the button keeps it pressed', held.r && !held.held);
await touch('touchEnd');
await nap(120);
ok('and lets go afterwards', !(await pad()).r);
await t.evaluate(id => window.sofa.tell(id, { mood: 'out', note: 'Out' }), me);
await p.waitForSelector('.pad.out');
await wifi(false);
await sofa(() => window.sofa.end());
await t.waitForFunction(() => window.sofa.shell.screen === 'scores');
await sofa(() => window.sofa.command('next'));
await t.waitForFunction(() => window.sofa.round?.phase === 'play' && window.sofa.shell.line === 'Round 2 of 3');
await wifi(true);
await p.waitForSelector('.offline', { state: 'detached' });
await nap(300);
ok(
  'a round missed on the phone leaves no grey pad behind',
  (await p.$('.pad:not(.out)')) && (await p.textContent('.top span')) === 'Round 2 of 3',
);
await until(() => p.isVisible('.top button'));
await sofa(() => window.sofa.command('pause'));
await nap(100);
await wifi(false);
g.close();
await t.waitForFunction(() => window.sofa.seats.every(s => !s.connected));
g = await guest(k, 'Leo', g.token);
await nap(300);
ok('a pause by the host is not undone by the first phone that wakes up', await sofa(() => window.sofa.shell.paused));
await wifi(true);
await p.waitForSelector('.offline', { state: 'detached' });
await sofa(() => window.sofa.command('resume'));
for (let i = 0; i < 2; i++) {
  await t.waitForFunction(() => window.sofa.round?.phase === 'play');
  await sofa(() => window.sofa.end());
  await t.waitForFunction(() => window.sofa.round?.phase !== 'over' || window.sofa.shell.screen !== 'play');
  await sofa(() => window.sofa.command('next'));
}
await t.waitForFunction(() => window.sofa.shell.screen === 'podium');
await t.screenshot({ path: `${out}/edge-podium.png` });
await down();
await up('b');
await until(() => sofa(() => window.sofa.seats.some(s => s.connected)));
await nap(300);
{
  const db = new DatabaseSync(`${data}/b/sofa.db`, { readOnly: true }),
    r = db.prepare('SELECT results FROM matches').all(),
    w = db.prepare('SELECT max(n) n FROM wins').get();
  db.close();
  ok(
    'one match is saved once, also after a restart',
    r.length === 1 && w.n === 1 && JSON.parse(r[0].results).length >= 2,
  );
}
await sofa(() => window.sofa.command('quit'));
await p.waitForSelector('main.lobby');
g = await guest(k, 'Leo', g.token);
const crowd = [g];
for (const n of ['Rahan', 'Tanjina', 'Mummo', 'Eetu', 'Väinö', 'Siiri']) crowd.push(await guest(k, n));
crowd[0].close();
crowd[1].close();
await t.waitForFunction(() => window.sofa.seats.filter(s => !s.connected).length === 2);
await sofa(() => {
  window.sofa.limit(6);
  window.sofa.command('start');
});
await nap(200);
{
  const r = await sofa(() => window.sofa.shell.roster);
  ok(
    'people with a phone in hand play before people who left',
    r.length === 6 && [me, ...crowd.slice(2).map(w => w.id)].every(id => r.includes(id)),
  );
}
await sofa(() => window.sofa.command('quit'));
await p.waitForSelector('main.lobby');
await nap(200);
await p.screenshot({ path: `${out}/edge-lobby.png`, fullPage: true });
for (const w of crowd) w.close();
await nap(100);
const e = errs
  .flat()
  .filter(x => !/WebSocket connection/.test(x))
  .map(x => x.slice(0, 200));
ok(`no page errors ${e.slice(0, 4).join(' | ')}`, !e.length);
await br.close();
srv.kill();
