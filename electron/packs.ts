// The format of an update, and the checks it must pass. Used by the launcher, by the updater and in the same shape by
// tools/pack.mjs. An update is two files: update.json (a signed list of files) and the pack (those files, one after
// another, compressed). Nothing from the internet runs before its signature and every file has been checked.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface PackFile {
  path: string;
  size: number;
  sha256: string;
}
export interface Manifest {
  format: 1;
  version: string;
  /** Which installed app this update runs in: `sofa.shell` in package.json. */
  shell: number;
  /** One or two sentences for the players. */
  note: string;
  pack: { name: string; size: number; sha256: string };
  files: PackFile[];
}

export const isVersion = (v: unknown): v is string => typeof v === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v);
/** Above 0 when `a` is newer than `b`. */
export function compareVersions(a: string, b: string) {
  const x = a.split('.').map(Number),
    y = b.split('.').map(Number);
  return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
}
export const sha256 = (b: Buffer) => createHash('sha256').update(b).digest('hex');

const isPath = (p: unknown) =>
  typeof p === 'string' && /^(dist|out)(\/[\w-][\w.-]*)+$/.test(p) && !p.split('/').includes('..');
const isSize = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0 && (n as number) < 300e6;
const isHash = (h: unknown) => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);

/** Reads update.json. Throws unless it was signed with the key that belongs to `publicKey`. */
export function readManifest(text: string, publicKey: string): Manifest {
  const { manifest, signature } = JSON.parse(text) as { manifest: string; signature: string },
    key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  if (!verify(null, Buffer.from(String(manifest)), key, Buffer.from(String(signature), 'base64')))
    throw new Error('the signature is wrong');
  const m = JSON.parse(manifest) as Manifest;
  if (m.format !== 1) throw new Error(`unknown format ${m.format}`);
  const fine =
    isVersion(m.version) &&
    Number.isSafeInteger(m.shell) &&
    typeof m.note === 'string' &&
    /^[\w.-]+$/.test(m.pack.name) &&
    isSize(m.pack.size) &&
    isHash(m.pack.sha256) &&
    m.files.every(f => isPath(f.path) && isSize(f.size) && isHash(f.sha256)) &&
    m.files.some(f => f.path === 'out/main.mjs');
  if (!fine) throw new Error('the file list is wrong');
  return m;
}

/** Checks an unpacked update, every file of it. Throws when something is missing or changed. */
export function checkFolder(dir: string, publicKey: string): Manifest {
  const m = readManifest(readFileSync(join(dir, 'update.json'), 'utf8'), publicKey);
  for (const f of m.files) {
    const at = join(dir, f.path);
    if (!lstatSync(at).isFile() || sha256(readFileSync(at)) !== f.sha256) throw new Error(`${f.path} is damaged`);
  }
  return m;
}

/** What the launcher remembers between starts. */
export interface PackState {
  /** The update that is known to start. */
  good?: string;
  trying?: string;
  tries?: number;
  /** Updates that did not start. They are never offered again. */
  bad?: string[];
  /** The port to come back on after a restart, so the phones find the game again. */
  port?: number;
}
export function readState(dir: string): PackState {
  try {
    return (JSON.parse(readFileSync(join(dir, 'state.json'), 'utf8')) as PackState) ?? {};
  } catch {
    return {};
  }
}
export function saveState(dir: string, s: PackState) {
  const f = join(dir, 'state.json');
  writeFileSync(f + '.new', JSON.stringify(s));
  renameSync(f + '.new', f);
}
