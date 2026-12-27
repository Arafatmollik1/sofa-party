// Server restart, reconnect and access checks: node tools/rough.mjs <port> <outDir> <dist> <data>
import { spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import http from 'node:http';
import { WebSocket } from 'ws';
import { launch, slow, tvView, watch } from './browser.mjs';
const [port, out, dist, data] = process.argv.slice(2),
  ip = Object.values(networkInterfaces())
    .flat()
    .find(a => a.family === 'IPv4' && !a.internal).address,
  ok = (n, v) => {
    console.log(`${v ? 'ok  ' : 'FAIL'} ${n}`);
    if (!v) process.exitCode = 1;
  },
  nap = ms => new Promise(r => setTimeout(r, ms));
const up = async () => {
  const s = spawn('node', ['--experimental-sqlite', '--no-warnings', '--import', 'tsx', 'server/index.ts'], {
    env: { ...process.env, PORT: port, DIST: dist, DATA: data },
    stdio: 'ignore',
  });
  await nap(1300);
  return s;
};
let srv = await up();
const get = (path, h = {}, host = ip) =>
    new Promise(r =>
      http.get({ host, port, path, headers: h }, x => {
        x.resume();
        r(x.statusCode);
      }),
    ),
  ws = (url, origin) =>
    new Promise(r => {
      const w = new WebSocket(url, { origin });
      w.onopen = () => {
        w.close();
        r('open');
      };
      w.onerror = () => r('refused');
    });
ok('TV page refused from the network', (await get('/tv')) === 403);
ok('TV page works on this computer', (await get('/tv', {}, 'localhost')) === 200);
ok('wrong Host refused', (await get('/play', { host: 'evil.example' })) === 421);
ok('no path escape', (await get('/..%2f..%2f.env')) === 404 && (await get('/%2e%2e/package.json')) === 404);
ok(
  'TV link refused from the network',
  (await ws(`ws://${ip}:${port}/ws?role=tv`, `http://${ip}:${port}`)) === 'refused',
);
ok('other sites cannot connect', (await ws(`ws://${ip}:${port}/ws?role=phone`, 'http://evil.example')) === 'refused');
ok('own page can connect', (await ws(`ws://${ip}:${port}/ws?role=phone`, `http://${ip}:${port}`)) === 'open');
const junk = new WebSocket(`ws://${ip}:${port}/ws?role=phone`, { origin: `http://${ip}:${port}` });
await new Promise(r => (junk.onopen = r));
for (const m of [
  '{',
  'null',
  '[]',
  '{"t":"i","x":"a"}',
  '{"t":"join","name":"x"}',
  '{"t":"cmd","c":"start"}',
  '{"t":"hi","token":{}}',
  '{"t":"p","rtt":"zz"}',
])
  junk.send(m);
for (let i = 0; i < 1500; i++) junk.send('{"t":"p"}');
await nap(300);
junk.close();
ok('survives junk and flooding', (await get('/play')) === 200);
const b = await launch(),
  tv = await b.newPage(tvView(1280, 720)),
  e = [watch(tv, 'tv')];
await tv.goto(`http://localhost:${port}/tv`);
await tv.waitForSelector('.qr svg');
const code = (await tv.textContent('.addr span:last-child')).replace('Code ', '').trim(),
  ph = [];
for (const n of ['Aino', 'Leo']) {
  const c = await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }),
    p = await c.newPage();
  p.setDefaultTimeout(slow(9000));
  e.push(watch(p, n));
  await p.goto(`http://${ip}:${port}/play?k=${code}`);
  await p.fill('#n', n);
  await p.locator('button.big').tap();
  await p.waitForSelector('main.lobby');
  ph.push(p);
}
await ph[0].locator('#go').tap();
await ph[0].waitForSelector('#skip');
srv.kill('SIGKILL');
await ph[0].waitForSelector('.offline');
await tv.waitForSelector('.pause');
ok('server crash shows a clear message on TV and phone', true);
srv = await up();
await ph[0].waitForSelector('.offline', { state: 'detached' });
await ph[1].waitForSelector('.offline', { state: 'detached' });
await tv.waitForSelector('.pause', { state: 'detached', timeout: slow(9000) });
await nap(600);
const s = await tv.evaluate(() => ({
  seats: window.sofa.seats.map(x => [x.name, x.seat, x.connected]),
  screen: window.sofa.shell.screen,
  paused: window.sofa.shell.paused,
}));
ok(
  `everything resumes after restart ${JSON.stringify(s)}`,
  s.seats.length === 2 && s.seats.every(x => x[2]) && !s.paused,
);
await ph[1].context().close();
await tv.waitForFunction(() => window.sofa.seats.filter(x => x.connected).length === 1, null, { timeout: slow(6000) });
ok('a lost phone is noticed', true);
const p2 = await b.newContext(),
  again = await p2.newPage();
await again.goto(`http://${ip}:${port}/play?k=${code}`);
await again.waitForSelector('[data-as]');
await again.locator('[data-as]', { hasText: 'Leo' }).click();
await again.waitForFunction(() => window.sofaPhone.me?.name === 'Leo');
ok('"Played before?" gives the name back', true);
const errs = e
  .flat()
  .filter(x => !/WebSocket connection/.test(x))
  .map(x => x.slice(0, 200));
ok(`no page errors ${errs.slice(0, 4).join(' | ')}`, !errs.length);
await b.close();
srv.kill();
