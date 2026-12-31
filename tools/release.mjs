// Starts a release: npm run release -- <patch|minor|major|1.2.3> "What is new, for the players"
//   --full    people must download the whole app again (Electron, the launcher or the icon changed)
//   --small   the small update is enough, although one of those changed
//   --dry     check everything and show what would happen, change nothing
// It writes the version and CHANGELOG.md, commits, tags and pushes. GitHub builds a draft release with the apps. Then
// this computer signs the small update and adds it to the draft. If it stops while waiting for GitHub, carry on with
//   npm run release -- --finish
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { changesFor } from './changelog.mjs';
import { readKey } from './pack.mjs';

const args = process.argv.slice(2),
  flags = new Set(args.filter(a => a.startsWith('--'))),
  [bump, note] = args.filter(a => !a.startsWith('--')),
  git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim(),
  npm = (...a) => execFileSync('npm', a, { stdio: 'inherit', shell: process.platform === 'win32' }),
  stop = why => {
    console.error(why);
    process.exit(1);
  };
try {
  readKey();
  execFileSync('gh', ['auth', 'status'], { stdio: 'ignore' });
} catch (e) {
  stop(e.message.startsWith('Command') || e.code === 'ENOENT' ? 'Log in to GitHub first: gh auth login' : e.message);
}

/** Waits for the draft with both apps, then signs the update of the version in package.json and adds it. */
async function finish() {
  const { version, homepage } = JSON.parse(readFileSync('package.json', 'utf8')),
    tag = `v${version}`,
    gh = (...a) => execFileSync('gh', [...a, '-R', homepage], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
    assets = () => {
      try {
        return JSON.parse(gh('release', 'view', tag, '--json', 'assets')).assets.map(a => a.name);
      } catch {
        return [];
      }
    };
  if (git('status', '--porcelain') || git('rev-parse', 'HEAD') !== git('rev-parse', `${tag}^{commit}`))
    stop(`The files here are not exactly ${tag}, so they cannot become its update.`);
  npm('run', 'build');
  npm('run', 'pack');
  console.log(`\nWaiting for GitHub to build the apps (about 10 minutes): ${homepage}/actions`);
  for (let i = 0; ; i++) {
    const has = assets();
    if (has.some(n => n.endsWith('.dmg')) && has.some(n => n.endsWith('.exe'))) break;
    if (i > 120) stop('GitHub has no draft yet. Look at the page above, then run: npm run release -- --finish');
    await new Promise(r => setTimeout(r, 15_000));
  }
  gh('release', 'upload', tag, `release/Sofa-Party-${version}-update.bin`, 'release/update.json', '--clobber');
  const has = assets();
  if (!has.includes('update.json') || !has.includes(`Sofa-Party-${version}-update.bin`))
    stop('The update did not arrive on GitHub. Run: npm run release -- --finish');
  console.log(`
The draft is complete. Look at it and press Publish: ${homepage}/releases
Publishing sends the update to everybody. Until then nobody gets anything.`);
}
if (flags.has('--finish')) {
  await finish();
  process.exit(0);
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8')),
  now = pkg.version.split('.').map(Number),
  next =
    { patch: [now[0], now[1], now[2] + 1], minor: [now[0], now[1] + 1, 0], major: [now[0] + 1, 0, 0] }[bump]?.join(
      '.',
    ) ?? bump;
if (!/^\d+\.\d+\.\d+$/.test(next ?? '') || !note?.trim())
  stop('Use: npm run release -- <patch|minor|major|1.2.3> "What is new, for the players"');
const to = next.split('.').map(Number);
if ((to[0] - now[0] || to[1] - now[1] || to[2] - now[2]) <= 0) stop(`${next} is not newer than ${pkg.version}.`);
if (note.length > 160) stop(`The text is ${note.length} characters. Keep it under 160: it is read on a phone.`);
if (changesFor(next)) stop(`CHANGELOG.md already has ${next}.`);

git('fetch', '--quiet', '--tags', 'origin', 'main');
if (git('branch', '--show-current') !== 'main') stop('Switch to the main branch first.');
if (git('status', '--porcelain')) stop('Commit or remove your changes first.');
if (git('rev-list', '--count', 'HEAD..origin/main') !== '0') stop('GitHub has newer commits. Run git pull first.');
if (git('tag', '--list', `v${next}`)) stop(`The tag v${next} exists already.`);

// A small update replaces the game, not the installed app around it.
const last = git('describe', '--tags', '--abbrev=0', '--match', 'v*'),
  old = f => {
    try {
      return git('show', `${last}:${f}`);
    } catch {
      return '';
    }
  },
  electron = text => JSON.parse(text).packages['node_modules/electron'].version,
  before = electron(old('package-lock.json')),
  after = electron(readFileSync('package-lock.json', 'utf8')),
  changed = [
    before !== after && `Electron (${before} to ${after})`,
    ...[
      'electron/launcher.ts',
      'electron/packs.ts',
      'electron/update-key.pub',
      'electron/icons',
      'electron-builder.yml',
    ].filter(f => git('diff', '--name-only', last, 'HEAD', '--', f)),
  ].filter(Boolean),
  first = !JSON.parse(old('package.json')).sofa;
if (changed.length && !first && !flags.has('--full') && !flags.has('--small'))
  stop(
    `Changed since ${last}: ${changed.join(', ')}. The small update does not carry these.\n` +
      'Add --full if people need them, or --small if the game also works in the app they have.',
  );
const shell = pkg.sofa.shell + (flags.has('--full') ? 1 : 0),
  kind = first ? 'first version with updates' : flags.has('--full') ? 'whole app' : 'small update';
console.log(`${pkg.version} to ${next} (${kind})\n"${note.trim()}"\n`);

npm('run', 'check');
npm('test', '--', '--app');
if (flags.has('--dry')) {
  console.log('\nAll fine. Nothing was changed (--dry).');
  process.exit(0);
}

npm('version', next, '--no-git-tag-version');
const p = JSON.parse(readFileSync('package.json', 'utf8'));
p.sofa.shell = shell;
writeFileSync('package.json', JSON.stringify(p, null, 2) + '\n');
writeFileSync(
  'CHANGELOG.md',
  readFileSync('CHANGELOG.md', 'utf8').replace(/^## /m, () => `## ${next}\n\n${note.trim()}\n\n## `),
);
npm('exec', '--', 'prettier', '--write', '--log-level', 'warn', 'package.json', 'CHANGELOG.md');
git('add', 'package.json', 'package-lock.json', 'CHANGELOG.md');
git('commit', '-m', `Sofa Party ${next}`, '-m', note.trim());
git('tag', '-a', `v${next}`, '-m', `Sofa Party ${next}`);
git('push', '--atomic', 'origin', 'main', `v${next}`);
await finish();
