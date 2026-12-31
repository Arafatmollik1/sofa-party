// Makes the small update that installed apps download: npm run pack   (after npm run build)
//   release/update.json                        the signed list of files, with the version and what is new
//   release/Sofa-Party-<version>-update.bin    those files, one after another, compressed
// Signs with the private key in KEY_FILE. See docs/RELEASING.md.
import { createHash, createPrivateKey, createPublicKey, sign } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { changesFor } from './changelog.mjs';

/** Next to the repository, never in it. */
export const KEY_FILE = process.env.UPDATE_SIGNING_KEY_FILE ?? '../sofa-party-keys/update-key.pem';
/** The private key, or an error when it is missing or not the one that installed apps trust. */
export function readKey() {
  if (!existsSync(KEY_FILE)) throw new Error(`The signing key is not at ${KEY_FILE}. See docs/RELEASING.md.`);
  const key = createPrivateKey(readFileSync(KEY_FILE, 'utf8')),
    pub = createPublicKey(key).export({ type: 'spki', format: 'der' }).toString('base64');
  if (pub !== readFileSync('electron/update-key.pub', 'utf8').trim())
    throw new Error(
      'This key does not belong to electron/update-key.pub, so no installed app would accept the update.',
    );
  return key;
}

const sha256 = b => createHash('sha256').update(b).digest('hex');

/** `change` lets a test alter a file on the way in: (path, contents) => contents. */
export function makePack({ version, shell, note, key, out, change = (_path, b) => b }) {
  const paths = [
    ...readdirSync('dist', { recursive: true })
      .map(p => `dist/${String(p).replaceAll('\\', '/')}`)
      .filter(p => statSync(p).isFile() && !/(^|\/)\.|\.md$/.test(p)),
    'out/main.mjs',
  ].sort();
  const files = paths.map(path => ({ path, data: change(path, readFileSync(path)) })),
    packed = gzipSync(Buffer.concat(files.map(f => f.data)), { level: 9 }),
    name = `Sofa-Party-${version}-update.bin`,
    manifest = JSON.stringify({
      format: 1,
      version,
      shell,
      note,
      pack: { name, size: packed.length, sha256: sha256(packed) },
      files: files.map(({ path, data }) => ({ path, size: data.length, sha256: sha256(data) })),
    }),
    signature = sign(null, Buffer.from(manifest), key).toString('base64');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, name), packed);
  writeFileSync(join(out, 'update.json'), JSON.stringify({ manifest, signature }));
  return { name, size: packed.length, files: files.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const stop = why => {
      console.error(why);
      process.exit(1);
    },
    { version, sofa } = JSON.parse(readFileSync('package.json', 'utf8'));
  if (!existsSync('dist/tv.html') || !existsSync('out/main.mjs')) stop('Run npm run build first.');
  // An update replaces every sound too, so one without them would make all games silent.
  if (!existsSync('dist/audio/music_lobby.mp3')) stop('The sounds are missing from dist/audio.');
  const note = changesFor(version)?.note;
  if (!note) stop(`CHANGELOG.md has nothing about ${version}.`);
  const p = makePack({ version, shell: sofa.shell, note, key: readKey(), out: 'release' });
  console.log(`release/${p.name}: ${p.files} files, ${(p.size / 1048576).toFixed(1)} MB`);
}
