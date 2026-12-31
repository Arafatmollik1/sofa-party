import http from 'node:http';
import dgram from 'node:dgram';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { networkInterfaces } from 'node:os';
import { randomInt } from 'node:crypto';
import { WebSocketServer, type WebSocket } from 'ws';
import { renderSVG } from 'uqr';
import { openDb } from './db.ts';
import type { LeaderCmd, MatchRecord, SeatInfo, ShellState, UpdateOffer } from '../src/shared/types.ts';

export interface ServerOptions {
  /** Folder with the built pages (tv.html, play.html, assets). */
  dist: string;
  /** Folder for the local database. Created when missing. */
  data: string;
  /** Port to listen on. Default 4040. */
  port?: number;
  /** How many ports to try, counting up from `port`, when one is busy. Default 1. */
  portTries?: number;
  /** Put this address in the QR code instead of finding one. */
  hostIp?: string;
  bind?: string;
  log?: (line: string) => void;
  /** Phones load their page again when this changes. */
  version?: string;
  /** Shown on the TV for a moment after the start. */
  notice?: { title: string; text: string };
  /** The TV page runs and shows the lobby. */
  onTvReady?: () => void;
  /** The host said yes to the update. */
  onUpdate?: (o: UpdateOffer) => void;
}
export interface RunningServer {
  port: number;
  /** The TV screen. It only opens on the computer that runs the server. */
  tvUrl: string;
  /** The address phones open, or '' while the computer is not on a home network. */
  joinUrl(): string;
  /** Asks the host, in the lobby, whether to install a newer version. */
  offer(o: UpdateOffer): void;
  stop(): void;
}

/** The whole game server: serves the pages, seats the phones and passes their input to the TV screen. */
export async function startServer(o: ServerOptions): Promise<RunningServer> {
  const DIST = resolve(o.dist),
    DATA = resolve(o.data),
    log = o.log ?? (() => {});
  if (!existsSync(join(DIST, 'tv.html'))) throw new Error('The pages are not built yet. Run: npm run build');
  const db = openDb(DATA);
  let PORT = o.port ?? 4040;

  /* ---- address and room code ---- */
  const priv = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
  const real = /^(en|eth|wl|wi-?fi|ethernet)/i,
    fake = /virtual|vethernet|vmware|vbox|docker|wsl|hyper-v|loopback|bridge|tailscale|zerotier|tun|tap/i;
  /** The address this computer would use to reach the internet. Asking the system sends nothing over the network. */
  let routed = '';
  const askRoute = () =>
    new Promise<void>(done => {
      const s = dgram.createSocket('udp4');
      const end = (address: string) => {
        routed = address;
        try {
          s.close();
        } catch {
          /* already closed */
        }
        done();
      };
      s.once('error', () => end(''));
      s.connect(53, '192.0.2.1', () => {
        let address = '';
        try {
          address = s.address().address;
        } catch {
          /* no route */
        }
        end(address);
      });
    });
  const lanIp = () => {
    if (o.hostIp) return o.hostIp;
    const c: [string, string][] = [];
    for (const [n, l] of Object.entries(networkInterfaces()))
      for (const a of l ?? []) if (a.family === 'IPv4' && !a.internal && priv.test(a.address)) c.push([n, a.address]);
    if (c.some(a => a[1] === routed)) return routed;
    // Without a route, guess: real network cards first, virtual ones (VPNs, virtual machines) last.
    const rank = (n: string) => (fake.test(n) ? 2 : real.test(n) ? 0 : 1);
    c.sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], undefined, { numeric: true }));
    return c[0]?.[1] ?? null;
  };
  const newCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[randomInt(20)]).join('');
  let code = db.get('code') ?? '',
    codeAt = Number(db.get('codeAt') ?? 0);
  if (!code || Date.now() - codeAt > 12 * 36e5) {
    code = newCode();
    db.set('code', code);
    db.set('codeAt', String(Date.now()));
  }
  let ip: string | null = null;
  const url = () => (ip ? `http://${ip}:${PORT}` : ''),
    joinUrl = () => `${url()}/play?k=${code}`;

  /* ---- files ---- */
  const TYPES: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.mp3': 'audio/mpeg',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.glb': 'model/gltf-binary',
    '.json': 'application/json',
  };
  const loop = (a?: string) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  const hostOk = (h?: string) =>
    !!h && /^(localhost|127\.0\.0\.1|\[::1\]|\d+\.\d+\.\d+\.\d+|[\w-]+\.local)(:\d+)?$/i.test(h);
  const server = http.createServer((req, res) => {
    const end = (c: number, t: string, h: Record<string, string> = {}) => {
      res.writeHead(c, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...h });
      res.end(t);
    };
    if (!hostOk(req.headers.host)) return end(421, 'Wrong address');
    if (req.method !== 'GET' && req.method !== 'HEAD') return end(405, 'Not allowed');
    let p: string;
    try {
      const u = new URL(req.url ?? '/', 'http://x');
      p = decodeURIComponent(u.pathname);
      if (p === '/') return end(302, '', { Location: loop(req.socket.remoteAddress) ? '/tv' : `/play${u.search}` });
      if (p === '/play' && u.searchParams.has('code') && !u.searchParams.has('k'))
        return end(302, '', { Location: `/play?k=${encodeURIComponent(u.searchParams.get('code')!)}` });
    } catch {
      return end(400, 'Bad address');
    }
    if (p === '/tv' && !loop(req.socket.remoteAddress))
      return end(403, 'The TV screen only opens on the computer that runs the game.');
    if (p === '/tv' || p === '/play') p += '.html';
    const f = resolve(DIST, '.' + p);
    if (!f.startsWith(DIST + sep) || !existsSync(f) || !statSync(f).isFile()) return end(404, 'Not found');
    const size = statSync(f).size,
      ext = extname(f);
    res.writeHead(200, {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Content-Length': size,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': p.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : ext === '.html'
          ? 'no-store'
          : 'no-cache',
      ...(ext === '.html'
        ? {
            'Content-Security-Policy':
              "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws:; frame-ancestors 'none'",
          }
        : {}),
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(f)
      .on('error', () => res.destroy())
      .pipe(res);
  });

  /* ---- seats ---- */
  interface Seat extends SeatInfo {
    ws: WebSocket | null;
    seenAt: number;
    goneAt: number;
    left: boolean;
    tell: unknown;
  }
  const seats = new Map<string, Seat>();
  let tv: WebSocket | null = null,
    leader = '',
    shell: ShellState | null = null,
    update: UpdateOffer | null = null,
    updating = false,
    notice = o.notice;
  const HOST_GRACE = 4000;
  try {
    const was = JSON.parse(db.get('sofa') ?? 'null'),
      at = Date.now();
    if (was && at - was.at < 120000) {
      for (const [id, seat] of was.seats) {
        const p = db.byId(id);
        if (p)
          seats.set(id, {
            ...p,
            seat,
            connected: false,
            wins: db.wins(id),
            rtt: 0,
            ws: null,
            // The host's phone gets some extra time to come back before somebody else becomes the host.
            seenAt: id === was.leader ? at + 10000 : at,
            goneAt: at,
            left: true,
            tell: null,
          });
      }
      leader = was.leader;
    }
  } catch {
    /* start with an empty sofa */
  }
  const send = (w: WebSocket | null, o: unknown) => {
      if (w?.readyState === 1) w.send(typeof o === 'string' ? o : JSON.stringify(o));
    },
    phones = (o: unknown) => {
      const s = JSON.stringify(o);
      for (const p of seats.values()) send(p.ws, s);
    };
  const setUpdate = (u: UpdateOffer | null) => {
    if (updating) return;
    update = u;
    const m = { t: 'update', o: u };
    send(tv, m);
    phones(m);
  };
  const list = (): SeatInfo[] =>
    [...seats.values()]
      .sort((a, b) => a.seat - b.seat)
      .map(({ id, seat, name, face, connected, wins, rtt }) => ({ id, seat, name, face, connected, wins, rtt }));
  /** A host who reloads or glances at another app keeps the role for a few seconds. */
  const hostGone = () => {
      const h = seats.get(leader);
      return !h || (!h.connected && Date.now() - h.seenAt > HOST_GRACE);
    },
    full = () => seats.size > 7 && [...seats.values()].every(s => s.connected);
  function seatsChanged() {
    if (hostGone()) {
      const next = [...seats.values()].filter(s => s.connected).sort((a, b) => a.seat - b.seat)[0];
      if (next) leader = next.id;
      else if (!seats.has(leader)) leader = '';
    }
    const m = { t: 'seats', seats: list(), leader };
    send(tv, m);
    phones(m);
  }
  const hostMsg = () => ({
    t: 'host',
    url: url(),
    code,
    qr: ip ? renderSVG(joinUrl(), { border: 0, blackColor: '#2B1740', whiteColor: '#ffffff' }) : '',
  });
  const clean = (s: unknown) =>
      String(s ?? '')
        .normalize('NFC')
        .replace(/[\p{C}<>]/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 12)
        .trim(),
    num = (v: unknown) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(-1, Math.min(1, n)) : 0;
    },
    int = (v: unknown) => {
      const n = Number(v);
      return Number.isSafeInteger(n) && n >= 0 ? n : 0;
    };
  function sit(ws: WebSocket, p: { id: string; name: string; face: number }, token?: string): Seat | null {
    let s = seats.get(p.id);
    if (!s) {
      const used = new Set([...seats.values()].map(x => x.seat));
      let n = 0;
      while (used.has(n)) n++;
      if (n > 7) {
        const ghost = [...seats.values()].filter(x => !x.connected).sort((a, b) => a.goneAt - b.goneAt)[0];
        if (!ghost) {
          send(ws, { t: 'full' });
          return null;
        }
        n = ghost.seat;
        ghost.ws?.close(4003, 'idle');
        seats.delete(ghost.id);
      }
      s = {
        id: p.id,
        seat: n,
        name: p.name,
        face: p.face,
        connected: true,
        wins: db.wins(p.id),
        rtt: 0,
        ws,
        seenAt: Date.now(),
        goneAt: 0,
        left: false,
        tell: null,
      };
      seats.set(p.id, s);
      log(`${p.name} joined`);
    }
    if (s.ws && s.ws !== ws) s.ws.close(4001, 'replaced');
    Object.assign(s, { ws, name: p.name, face: p.face, connected: true, left: false, seenAt: Date.now() });
    db.seen(p.id);
    send(ws, { t: 'you', id: p.id, token, seat: s.seat, name: s.name, face: s.face, v: o.version });
    if (update) send(ws, { t: 'update', o: update });
    if (shell) send(ws, { t: 'shell', s: shell });
    if (s.tell && shell?.screen === 'play') send(ws, { t: 'tell', v: s.tell });
    if (shell && !tv) send(ws, { t: 'notv' });
    seatsChanged();
    return s;
  }
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false }),
    wssTv = new WebSocketServer({ noServer: true, maxPayload: 65536, perMessageDeflate: false });
  let tries: number[] = [];
  server.on('upgrade', (req, sock, head) => {
    sock.on('error', () => {});
    const no = () => {
      sock.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      sock.destroy();
    };
    let u: URL,
      oh = '';
    try {
      u = new URL(req.url ?? '/', 'http://x');
      oh = new URL(req.headers.origin ?? '').host;
    } catch {
      return no();
    }
    if (u.pathname !== '/ws' || !hostOk(req.headers.host) || oh !== req.headers.host) return no();
    (sock as import('node:net').Socket).setNoDelay(true);
    if (u.searchParams.get('role') === 'tv') {
      if (!loop(req.socket.remoteAddress)) return no();
      return wssTv.handleUpgrade(req, sock, head, onTv);
    }
    if (wss.clients.size >= 24) return no();
    wss.handleUpgrade(req, sock, head, onPhone);
  });
  function onTv(ws: WebSocket) {
    if (tv) tv.close(4001, 'replaced');
    tv = ws;
    shell = null;
    send(ws, hostMsg());
    send(ws, { t: 'seats', seats: list(), leader });
    if (update) send(ws, { t: 'update', o: update });
    log('TV screen connected');
    ws.on('error', () => {});
    ws.on('close', () => {
      if (tv === ws) {
        tv = null;
        log('TV screen closed');
        phones({ t: 'notv' });
      }
    });
    ws.on('message', d => {
      if (tv !== ws) return;
      let m: any;
      try {
        m = JSON.parse(String(d));
      } catch {
        return;
      }
      if (m.t === 'shell') {
        if (shell && m.s.screen !== shell.screen) for (const s of seats.values()) s.tell = null;
        if (!shell) {
          o.onTvReady?.();
          if (notice) send(ws, { t: 'notice', ...notice });
          notice = undefined;
        }
        shell = m.s;
        phones({ t: 'shell', s: shell });
      } else if (m.t === 'tell') {
        const s = seats.get(m.id);
        if (s) {
          s.tell = { ...(s.tell as object | null), ...m.v, buzz: 0, cooldownMs: 0 };
          send(s.ws, { t: 'tell', v: m.v });
        }
      } else if (m.t === 'match') {
        try {
          db.saveMatch(m.m as MatchRecord);
          for (const s of seats.values()) s.wins = db.wins(s.id);
          log(`Saved ${m.m.game}`);
          seatsChanged();
        } catch (e) {
          console.error('Could not save the match', e);
        }
      }
    });
  }
  function onPhone(ws: WebSocket) {
    let me: Seat | null = null,
      ok = false,
      budget = 120,
      at = Date.now();
    const need = (bad = false) =>
      send(
        ws,
        ok
          ? {
              t: 'need',
              what: 'name',
              v: o.version,
              known: db
                .recent()
                .filter(p => !seats.get(p.id)?.connected)
                .slice(0, 8),
            }
          : { t: 'need', what: 'code', bad, v: o.version },
      );
    const codeOk = (c: unknown) => {
      const n = Date.now();
      tries = tries.filter(t => n - t < 60000);
      if (tries.length > 30) return false;
      if (String(c ?? '').toUpperCase() === code) return true;
      tries.push(n);
      return false;
    };
    ws.on('error', () => {});
    ws.on('close', c => {
      if (me && me.ws === ws) {
        me.ws = null;
        me.connected = false;
        me.goneAt = Date.now();
        me.left = c === 1001;
        seatsChanged();
      }
    });
    ws.on('message', d => {
      const now = Date.now();
      budget = Math.min(160, budget + (now - at) * 0.12);
      at = now;
      if (--budget < 0) return;
      let m: any;
      try {
        m = JSON.parse(String(d));
      } catch {
        return;
      }
      if (!m || typeof m !== 'object') return;
      if (me) {
        me.seenAt = now;
        if (!me.connected && me.ws === ws) {
          me.connected = true;
          seatsChanged();
        }
      }
      if (m.t === 'i') {
        if (me && me.ws === ws)
          send(tv, {
            t: 'i',
            id: me.id,
            e: int(m.e),
            n: int(m.n),
            x: num(m.x),
            y: num(m.y),
            h: m.h ? 1 : 0,
            l: m.l ? 1 : 0,
            r: m.r ? 1 : 0,
            a: int(m.a),
            s: int(m.s),
            sx: num(m.sx),
            sy: num(m.sy),
          });
      } else if (m.t === 'p') {
        send(ws, { t: 'q', c: m.c });
        if (me) me.rtt = Math.min(9999, int(Math.round(Number(m.rtt))));
      } else if (m.t === 'hi') {
        const p = typeof m.token === 'string' ? db.byToken(m.token) : null;
        ok = !!p || codeOk(m.code);
        if (p) me = sit(ws, p);
        else need(!!m.code && !ok);
      } else if (m.t === 'code') {
        ok = codeOk(m.code);
        need(!ok);
      } else if (m.t === 'join') {
        if (!ok) return need();
        const face = int(m.face) % 8;
        if (me) {
          if (m.as !== undefined) return;
          const name = clean(m.name) || me.name;
          db.edit(me.id, name, face);
          me = sit(ws, { id: me.id, name, face });
          return;
        }
        if (typeof m.as === 'string') {
          const p = db.byId(m.as);
          if (p && !seats.get(p.id)?.connected) {
            me = sit(ws, p, db.newToken(p.id));
            return;
          }
          return need();
        }
        const name = clean(m.name);
        if (!name) return need();
        if (full()) return send(ws, { t: 'full' });
        const p = db.create(name, face);
        me = sit(ws, p, p.token);
      } else if (m.t === 'wave') {
        if (me) send(tv, { t: 'wave', id: me.id });
      } else if (m.t === 'leave') {
        if (me) {
          seats.delete(me.id);
          me = null;
          seatsChanged();
          need();
        }
      } else if (m.t === 'cmd' && me && me.id === leader) {
        const c = m.c as LeaderCmd;
        if (c === 'kick') {
          const k = seats.get(String(m.v));
          if (k && k !== me) {
            send(k.ws, { t: 'kicked' });
            k.ws?.close(4002, 'removed');
            seats.delete(k.id);
            seatsChanged();
          }
        } else if (c === 'later') setUpdate(null);
        else if (c === 'update') {
          // Never in the middle of a game.
          if (!update || updating || shell?.screen !== 'lobby') return;
          if (update.kind === 'app') setUpdate({ ...update, opened: true });
          else {
            updating = true;
            send(tv, { t: 'updating' });
            phones({ t: 'updating' });
          }
          o.onUpdate?.(update);
        } else if (updating) return;
        else if (['pick', 'start', 'bots', 'pause', 'resume', 'quit', 'next'].includes(c))
          send(tv, { t: 'cmd', id: me.id, c, v: typeof m.v === 'string' ? m.v.slice(0, 40) : Number(m.v) || 0 });
      }
    });
  }
  /* A locked phone looks the same as a lost one, so only a closed page (1001) frees its seat quickly, and nobody loses a seat during a pause. */
  const tick = setInterval(() => {
    const now = Date.now();
    let ch = hostGone() && [...seats.values()].some(s => s.connected);
    for (const s of seats.values()) {
      if (s.connected && now - s.seenAt > 3500) {
        s.connected = false;
        s.goneAt = now;
        ch = true;
      }
      if (shell?.paused) s.goneAt += 1000;
      if (!s.connected && now - s.goneAt > (s.left && (!shell || shell.screen === 'lobby') ? 25000 : 180000)) {
        s.ws?.close(4003, 'idle');
        seats.delete(s.id);
        ch = true;
      }
    }
    if (ch) seatsChanged();
    else send(tv, { t: 'seats', seats: list(), leader });
    if (seats.size)
      db.set('sofa', JSON.stringify({ at: now, leader, seats: [...seats.values()].map(s => [s.id, s.seat]) }));
    void askRoute();
    const n = lanIp();
    if (n !== ip) {
      ip = n;
      log(`Address is now ${url() || 'missing'}`);
      send(tv, hostMsg());
    }
  }, 1000);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    clearInterval(tick);
    for (const w of [...wss.clients, ...wssTv.clients]) w.terminate();
    server.close();
    try {
      db.close();
    } catch {
      /* already closed */
    }
  };
  const listen = (triesLeft: number) =>
    new Promise<RunningServer>((ok, fail) => {
      const onError = (e: NodeJS.ErrnoException) => {
        if (e.code === 'EADDRINUSE' && triesLeft > 1) {
          PORT++;
          ok(listen(triesLeft - 1));
        } else {
          stop();
          fail(e);
        }
      };
      server.once('error', onError);
      server.listen(PORT, o.bind ?? '0.0.0.0', () => {
        server.off('error', onError);
        server.on('error', e => log(`Server error: ${e.message}`));
        log(`TV      http://localhost:${PORT}/tv`);
        log(`Phones  ${ip ? joinUrl() : 'connect this computer to your home network first'}`);
        ok({
          port: PORT,
          tvUrl: `http://localhost:${PORT}/tv`,
          joinUrl: () => (ip ? joinUrl() : ''),
          offer: setUpdate,
          stop,
        });
      });
    });
  await askRoute();
  ip = lanIp();
  return listen(o.portTries ?? 1);
}
