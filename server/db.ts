import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import type { MatchRecord } from '../src/shared/types.ts';
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
export interface PlayerRow {
  id: string;
  name: string;
  face: number;
}
export function openDb(dir: string) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'sofa.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY, token TEXT, name TEXT NOT NULL, face INTEGER NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS matches(id TEXT PRIMARY KEY, game TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER NOT NULL, results TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS wins(player TEXT PRIMARY KEY, n INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);`);
  const q = {
    byToken: db.prepare('SELECT id,name,face FROM players WHERE token=?'),
    byId: db.prepare('SELECT id,name,face FROM players WHERE id=?'),
    add: db.prepare('INSERT INTO players(id,token,name,face,created,updated,seen) VALUES(?,?,?,?,?,?,?)'),
    edit: db.prepare('UPDATE players SET name=?,face=?,updated=? WHERE id=?'),
    token: db.prepare('UPDATE players SET token=? WHERE id=?'),
    seen: db.prepare('UPDATE players SET seen=? WHERE id=?'),
    recent: db.prepare('SELECT id,name,face FROM players ORDER BY seen DESC LIMIT 12'),
    match: db.prepare('INSERT OR IGNORE INTO matches(id,game,started,ended,results) VALUES(?,?,?,?,?)'),
    win: db.prepare('INSERT INTO wins(player,n) VALUES(?,1) ON CONFLICT(player) DO UPDATE SET n=n+1'),
    wins: db.prepare('SELECT n FROM wins WHERE player=?'),
    get: db.prepare('SELECT v FROM kv WHERE k=?'),
    set: db.prepare('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v'),
  };
  const row = (r: unknown) => (r ? (r as PlayerRow) : null),
    fresh = () => randomBytes(24).toString('base64url');
  return {
    byToken: (t: string) => row(q.byToken.get(hash(t))),
    byId: (id: string) => row(q.byId.get(id)),
    create(name: string, face: number) {
      const id = randomUUID(),
        token = fresh(),
        n = Date.now();
      q.add.run(id, hash(token), name, face, n, n, n);
      return { id, name, face, token };
    },
    newToken(id: string) {
      const t = fresh();
      q.token.run(hash(t), id);
      return t;
    },
    edit(id: string, name: string, face: number) {
      q.edit.run(name, face, Date.now(), id);
    },
    seen(id: string) {
      q.seen.run(Date.now(), id);
    },
    recent: () => q.recent.all() as unknown as PlayerRow[],
    wins: (id: string) => (q.wins.get(id) as { n: number } | undefined)?.n ?? 0,
    saveMatch(m: MatchRecord) {
      if (!Number(q.match.run(m.id, m.game, m.startedAt, m.endedAt, JSON.stringify(m.results)).changes)) return;
      for (const r of m.results) if (r.playerId && r.place === 1) q.win.run(r.playerId);
    },
    get: (k: string) => (q.get.get(k) as { v: string } | undefined)?.v ?? null,
    set(k: string, v: string) {
      q.set.run(k, v);
    },
    close() {
      db.close();
    },
  };
}
