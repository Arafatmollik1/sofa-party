// Rehearses updates with the real desktop app, hidden, against a pretend GitHub on this computer:
//   node --experimental-sqlite --no-warnings --import tsx tools/update-test.mjs [path of a built app]
// Needs dist/ and out/ (npm run build). Uses its own keys and folders, never the installed game or its data.
import { spawn } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { watchForUpdates } from '../electron/updater.ts';
import { makePack } from './pack.mjs';

const built = process.argv[2],
  { version: base, sofa } = JSON.parse(readFileSync('package.json', 'utf8')),
  tmp = mkdtempSync(join(tmpdir(), 'sofa-party-update-')),
  mine = generateKeyPairSync('ed25519'),
  other = generateKeyPairSync('ed25519'),
  pub = mine.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
  nap = ms => new Promise(r => setTimeout(r, ms)),
  apps = [];
let failures = 0;
const ok = (name, fine, extra = '') => {
  console.log(`${fine ? 'ok  ' : 'FAIL'} ${name}${fine || !extra ? '' : `: ${extra}`}`);
  if (!fine) failures++;
};
async function until(what, fn, seconds = 30) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await nap(100)) {
    const v = await fn();
    if (v) return v;
  }
  throw new Error(`waited ${seconds} s for ${what}`);
}

/** A pretend GitHub. `show` decides which release is the latest one. */
async function github() {
  let dir = '';
  const s = http.createServer((q, r) => {
    const f = join(dir, q.url.slice(1).split('?')[0]);
    if (!dir || !existsSync(f)) return r.writeHead(404).end();
    r.writeHead(200).end(readFileSync(f));
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  return { feed: `http://127.0.0.1:${s.address().port}/update.json`, show: d => (dir = d), close: () => s.close() };
}
const release = (name, o) => {
  const out = join(tmp, 'releases', name);
  makePack({ shell: sofa.shell, note: `What is new in ${o.version}`, key: mine.privateKey, out, ...o });
  return out;
};

/* ---- updates that must be refused, or need the whole app: the updater alone, without the app ---- */
async function refusals() {
  const cases = {
    'signed by somebody else': release('forged', { version: '99.0.0', key: other.privateKey }),
    'changed after signing': release('changed', { version: '99.0.0' }),
    'damaged download': release('damaged', { version: '99.0.0' }),
    'older version': release('older', { version: '0.0.1' }),
    'same version': release('same', { version: base }),
    'release without updates': '',
    'needs the whole app': release('app', { version: '99.0.0', shell: sofa.shell + 1 }),
    'good one': release('fine', { version: '99.0.0' }),
  };
  const j = join(cases['changed after signing'], 'update.json');
  writeFileSync(j, readFileSync(j, 'utf8').replaceAll('99.0.0', '99.0.1'));
  const b = join(cases['damaged download'], 'Sofa-Party-99.0.0-update.bin'),
    bytes = readFileSync(b);
  bytes[bytes.length >> 1] ^= 1;
  writeFileSync(b, bytes);
  await Promise.all(
    Object.entries(cases).map(async ([name, dir], i) => {
      const g = await github(),
        updates = join(tmp, 'alone', String(i));
      mkdirSync(updates, { recursive: true });
      g.show(dir);
      let offer = null,
        said = '';
      const home = 'https://github.invalid';
      watchForUpdates(
        { version: base, shell: sofa.shell, key: pub, home, feed: g.feed, updates },
        line => (said += line),
        o => (offer = o),
      );
      for (let n = 0; n < 40 && !offer && !said; n++) await nap(100);
      const kept = readdirSync(updates).filter(d => /^\d/.test(d));
      if (name === 'good one') ok(`${name}: offered`, offer?.kind === 'ready' && kept[0] === '99.0.0', said);
      else if (name === 'needs the whole app') ok(`${name}: says so`, offer?.kind === 'app' && !kept.length, said);
      else ok(`${name}: refused`, !offer && !kept.length, JSON.stringify(offer));
      g.close();
    }),
  );
}

/* ---- the real app ---- */
async function openApp(name, g) {
  const data = join(tmp, name);
  mkdirSync(data, { recursive: true });
  const env = {
      ...process.env,
      SOFA_SMOKE: 'hold',
      SOFA_DATA: data,
      SOFA_UPDATE_URL: g.feed,
      SOFA_UPDATE_KEY: pub,
    },
    cmd = built ?? (await import('electron')).default,
    // Linux test machines do not let Chromium build its sandbox.
    args = [...(process.platform === 'linux' && process.env.CI ? ['--no-sandbox'] : []), ...(built ? [] : ['.'])];
  spawn(cmd, args, { env, stdio: 'ignore' });
  let last = 0;
  apps.push(data);
  const log = () => (existsSync(join(data, 'log.txt')) ? readFileSync(join(data, 'log.txt'), 'utf8') : '');
  return {
    log,
    /** Waits for the next start of the app and tells which version came up. */
    async started() {
      const [, version, pid] = await until(
        `${name} to start`,
        () => {
          const m = /Sofa Party (\S+) on .* process (\d+)/.exec(log());
          return m && Number(m[2]) !== last && log().includes('TV screen connected') ? m : null;
        },
        150,
      );
      last = Number(pid);
      return { version, port: Number(/localhost:(\d+)\/tv/.exec(log())[1]) };
    },
    code() {
      const db = new DatabaseSync(join(data, 'sofa.db'), { readOnly: true }),
        { v } = db.prepare("SELECT v FROM kv WHERE k='code'").get();
      db.close();
      return v;
    },
  };
}
/** A phone that remembers its seat, the way the real page does. */
function phone(name) {
  const p = { token: undefined, you: null, offer: null, updating: false, leader: '', shell: null, ws: null };
  p.send = o => p.ws.send(JSON.stringify(o));
  p.join = (port, code) => {
    Object.assign(p, { you: null, offer: null, updating: false, shell: null });
    const w = (p.ws = new WebSocket(`ws://127.0.0.1:${port}/ws?role=phone`, { origin: `http://127.0.0.1:${port}` }));
    w.on('error', () => {});
    w.on('open', () => p.send({ t: 'hi', token: p.token, code }));
    w.on('message', d => {
      const m = JSON.parse(String(d));
      if (m.t === 'need' && m.what === 'name') p.send({ t: 'join', name, face: 1 });
      else if (m.t === 'you') {
        p.token = m.token ?? p.token;
        p.you = m;
      } else if (m.t === 'seats') p.leader = m.leader;
      else if (m.t === 'shell') p.shell = m.s;
      else if (m.t === 'update') p.offer = m.o;
      else if (m.t === 'updating') p.updating = true;
    });
    const beat = setInterval(() => (w.readyState === 1 ? p.send({ t: 'p', c: 1, rtt: 1 }) : clearInterval(beat)), 1000);
    return until(`${name} to sit down`, () => p.you && p.shell);
  };
  return p;
}

async function goodThenBroken() {
  const g = await github();
  g.show(release('good', { version: '99.0.0' }));
  const app = await openApp('first', g),
    a = await app.started(),
    host = phone('Host'),
    guest = phone('Guest'),
    code = app.code();
  ok('starts with the version inside the app', a.version === base, a.version);
  await host.join(a.port, code);
  await guest.join(a.port, code);
  await until('the offer', () => host.offer);
  ok('the host is asked', host.offer.version === '99.0.0' && host.offer.note === 'What is new in 99.0.0');
  guest.send({ t: 'cmd', c: 'update' });
  await nap(500);
  ok('only the host can say yes', !host.updating && !guest.updating);
  const seats = [host.you.seat, guest.you.seat].join();

  // The next release is already waiting, and its program is broken.
  g.show(
    release('broken', {
      version: '99.1.0',
      change: (p, b) => (p === 'out/main.mjs' ? Buffer.from('throw new Error("broken on purpose")') : b),
    }),
  );
  const t = Date.now();
  host.send({ t: 'cmd', c: 'update' });
  await until('the message on the phones', () => host.updating && guest.updating, 5);
  const b = await app.started();
  console.log(`     back after ${((Date.now() - t) / 1000).toFixed(1)} s`);
  ok('comes back as the new version', b.version === '99.0.0', b.version);
  ok('on the same port', b.port === a.port, `${a.port}, then ${b.port}`);
  await guest.join(b.port);
  await host.join(b.port);
  ok('everyone is back in their seat', [host.you.seat, guest.you.seat].join() === seats && host.you.v === '99.0.0');
  ok('the host is still the host', host.leader === host.you.id);

  await until('the second offer', () => host.offer?.version === '99.1.0');
  host.send({ t: 'cmd', c: 'update' });
  const c = await app.started();
  ok('a broken update goes back by itself', c.version === '99.0.0', c.version);
  await host.join(c.port);
  await nap(3000);
  ok('and is not offered again', !host.offer);
  g.close();
}

async function blankScreen() {
  const g = await github();
  g.show(
    release('blank', {
      version: '99.0.0',
      // Not the script: its name would stay the same, and the browser would use the one it remembers.
      change: (p, b) => (p === 'dist/tv.html' ? Buffer.from('<!doctype html><title>blank on purpose</title>') : b),
    }),
  );
  const app = await openApp('second', g),
    a = await app.started(),
    host = phone('Host');
  await host.join(a.port, app.code());
  await until('the offer', () => host.offer);
  // By the time it has gone back, there is a release that needs the whole app.
  g.show(release('second-app', { version: '99.1.0', shell: sofa.shell + 1 }));
  host.send({ t: 'cmd', c: 'update' });
  const b = await app.started();
  ok('an update with a blank screen goes back by itself', b.version === base, b.version);
  await host.join(b.port);
  await until('the offer of the whole app', () => host.offer?.kind === 'app');
  host.send({ t: 'cmd', c: 'update' });
  await until('the note about the download page', () => host.offer?.opened, 5);
  host.send({ t: 'cmd', c: 'later' });
  await until('the popup to close', () => !host.offer, 5);
  ok('a release that needs the whole app shows the download page, and "Later" closes the popup', !host.updating);
  g.close();
}

try {
  await Promise.all([refusals(), goodThenBroken(), blankScreen()]);
} catch (e) {
  ok('rehearsal finished', false, e.message);
}
// Each app writes its own process number down, also after a restart that nobody waited for.
const stopApps = () => {
  for (const data of apps)
    try {
      process.kill(Number(/, process (\d+)/.exec(readFileSync(join(data, 'log.txt'), 'utf8'))[1]));
    } catch {
      /* it already stopped */
    }
};
stopApps();
if (failures) {
  // One may have been in the middle of a restart.
  await nap(5000);
  stopApps();
}
console.log(failures ? `${failures} failed. Files: ${tmp}` : 'Updates work');
process.exit(failures ? 1 : 0);
