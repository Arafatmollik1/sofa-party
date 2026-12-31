// Looks on GitHub for a newer version, downloads it quietly and then offers it. Installing is up to the players: see
// `offer` in server.ts and the popup in src/phone/main.ts. Without internet it does nothing.
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { gunzip } from 'node:zlib';
import type { Launch } from './launcher.ts';
import { checkFolder, compareVersions, readManifest, readState, sha256, type Manifest } from './packs.ts';
import type { UpdateOffer } from '../src/shared/types.ts';

const HOUR = 3600e3,
  unzip = promisify(gunzip);

async function download(url: string, limit: number, seconds: number): Promise<Buffer | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(seconds * 1000), cache: 'no-store' });
  // A release from before updates existed has no update.json.
  if (r.status === 404) return null;
  if (!r.ok || !r.body) throw new Error(`the server answered ${r.status}`);
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of r.body) {
    size += part.length;
    if (size > limit) throw new Error('the file is too big');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function fetchPack(m: Manifest, signed: Buffer, l: Launch) {
  const url = l.feed.startsWith(l.home)
      ? `${l.home}/releases/download/v${m.version}/${m.pack.name}`
      : new URL(m.pack.name, l.feed).href,
    zipped = await download(url, m.pack.size, 900);
  if (!zipped || zipped.length !== m.pack.size || sha256(zipped) !== m.pack.sha256)
    throw new Error('the download is damaged');
  const total = m.files.reduce((n, f) => n + f.size, 0),
    all = await unzip(zipped, { maxOutputLength: total + 1 }),
    tmp = join(l.updates, 'new');
  if (all.length !== total) throw new Error('the download has the wrong size');
  rmSync(tmp, { recursive: true, force: true });
  let at = 0;
  for (const f of m.files) {
    const to = join(tmp, f.path);
    await mkdir(dirname(to), { recursive: true });
    await writeFile(to, all.subarray(at, (at += f.size)));
  }
  await writeFile(join(tmp, 'update.json'), signed);
  checkFolder(tmp, l.key);
  const to = join(l.updates, m.version);
  rmSync(to, { recursive: true, force: true });
  await rename(tmp, to);
}

/** Calls `offer` once for each new version. Checks now, and then every few hours while the game stays open. */
export function watchForUpdates(l: Launch, log: (line: string) => void, offer: (o: UpdateOffer) => void) {
  if (!l.feed) return;
  let offered = l.version;
  async function check() {
    const signed = await download(l.feed, 1e6, 20);
    if (!signed) return;
    const m = readManifest(signed.toString('utf8'), l.key);
    if (compareVersions(m.version, offered) <= 0 || m.shell < l.shell) return;
    if (m.shell > l.shell) {
      log(`Version ${m.version} is out and needs the whole app again`);
      offered = m.version;
      return offer({ kind: 'app', version: m.version, note: m.note });
    }
    if (readState(l.updates).bad?.includes(m.version)) return;
    let have = false;
    if (existsSync(join(l.updates, m.version)))
      try {
        have = checkFolder(join(l.updates, m.version), l.key).pack.sha256 === m.pack.sha256;
      } catch {
        /* download it again */
      }
    if (!have) await fetchPack(m, signed, l);
    // Only the version that runs and the newest one are of use.
    for (const d of readdirSync(l.updates))
      if (/^\d/.test(d) && d !== m.version && d !== l.version)
        rmSync(join(l.updates, d), { recursive: true, force: true });
    log(`Version ${m.version} is downloaded and ready`);
    offered = m.version;
    offer({ kind: 'ready', version: m.version, note: m.note });
  }
  const again = () =>
    void check().then(
      () => setTimeout(again, 3 * HOUR).unref(),
      e => {
        log(`No update check: ${e instanceof Error ? ((e.cause as Error)?.message ?? e.message) : e}`);
        setTimeout(again, HOUR / 4).unref();
      },
    );
  again();
}
