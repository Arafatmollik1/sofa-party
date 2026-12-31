// Every automatic check, one after another: npm test
//   --no-build   use the pages already in dist/ and out/
//   --quick      only the bot rounds, skip the phone and TV flow tests
//   --app        also start the desktop app, hidden, let it test itself, and rehearse updates
// One browser runs at a time, so this is safe on a small laptop. It takes a few minutes.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import net from 'node:net';

const flags = new Set(process.argv.slice(2)),
  tmp = mkdtempSync(join(tmpdir(), 'sofa-party-test-')),
  node = process.execPath,
  serverArgs = ['--experimental-sqlite', '--no-warnings', '--import', 'tsx', 'server/index.ts'],
  results = [];

const freePort = () =>
  new Promise(ok => {
    const s = net.createServer();
    s.listen(0, () => {
      const { port } = s.address();
      s.close(() => ok(String(port)));
    });
  });
function run(name, cmd, args, o = {}) {
  return new Promise(ok => {
    console.log(`\n== ${name}`);
    const t = Date.now(),
      c = spawn(cmd, args, { stdio: 'inherit', ...o, env: { ...process.env, ...o.env } });
    c.on('error', e => {
      console.log(`could not start: ${e.message}`);
      results.push([name, false, 0]);
      ok(false);
    });
    c.on('exit', code => {
      results.push([name, code === 0, Math.round((Date.now() - t) / 1000)]);
      ok(code === 0);
    });
  });
}
const answers = port =>
  new Promise(ok => {
    http
      .get({ host: '127.0.0.1', port, path: '/tv', headers: { host: `localhost:${port}` } }, r => {
        r.resume();
        ok(r.statusCode === 200);
      })
      .on('error', () => ok(false));
  });
const dir = name => {
  const d = join(tmp, name);
  mkdirSync(d, { recursive: true });
  return d;
};

if (!flags.has('--no-build')) {
  // npm is a script on Windows, which only a shell can start.
  if (!(await run('build', 'npm run build', [], { shell: true }))) process.exit(1);
}

await run('bot rounds, every game', node, ['tools/sim.mjs', 'all']);

if (!flags.has('--quick')) {
  // Phones join, pick each game, play, pause, reload and leave.
  const port = await freePort(),
    server = spawn(node, serverArgs, { env: { ...process.env, PORT: port, DATA: dir('flow-data') }, stdio: 'ignore' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise(r => setTimeout(r, 200));
    up = await answers(port);
  }
  if (up) await run('phone and TV flow', node, ['tools/e2e.mjs', port, dir('flow')]);
  else results.push(['phone and TV flow (server did not start)', false, 0]);
  server.kill();

  // These two start and stop their own servers.
  await run('awkward moments', node, [
    '--experimental-sqlite',
    '--no-warnings',
    'tools/edge.mjs',
    await freePort(),
    dir('edge'),
    'dist',
    dir('edge-data'),
  ]);
  await run('restarts and access', node, [
    '--no-warnings',
    'tools/rough.mjs',
    await freePort(),
    dir('rough'),
    'dist',
    dir('rough-data'),
  ]);
}

if (flags.has('--app')) {
  const electron = (await import('electron')).default,
    out = join(tmp, 'app.json'),
    // Linux test machines do not let Chromium build its sandbox.
    args = process.platform === 'linux' && process.env.CI ? ['--no-sandbox', '.'] : ['.'];
  await run('desktop app self-test', electron, args, {
    env: { SOFA_SMOKE: '1', SOFA_SMOKE_OUT: out, SOFA_DATA: dir('app-data') },
  });
  if (existsSync(out)) {
    const r = JSON.parse(readFileSync(out, 'utf8'));
    console.log(`   round finished: ${r.round?.finished}, phone page: ${r.phonePage}, sounds found: ${r.sounds}`);
  }
  await run('updates: install, refuse, go back', node, [
    '--experimental-sqlite',
    '--no-warnings',
    '--import',
    'tsx',
    'tools/update-test.mjs',
  ]);
}

console.log('\n== summary');
for (const [name, fine, seconds] of results) console.log(`${fine ? 'ok  ' : 'FAIL'} ${name} (${seconds} s)`);
console.log(`Screenshots and data from this run: ${tmp}`);
process.exit(results.every(r => r[1]) ? 0 : 1);
