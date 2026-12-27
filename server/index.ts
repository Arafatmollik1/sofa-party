// The game server alone, without the desktop window: `npm run serve`.
// Then open the TV address it prints in a browser on this computer.
import { join, resolve } from 'node:path';
import { startServer } from './server.ts';

const ROOT = resolve(import.meta.dirname, '..'),
  env = process.env,
  log = (s: string) => console.log(`${new Date().toTimeString().slice(0, 8)}  ${s}`);
try {
  const server = await startServer({
    dist: env.DIST ?? join(ROOT, 'dist'),
    data: env.DATA ?? join(ROOT, 'data'),
    port: env.PORT ? Number(env.PORT) : undefined,
    hostIp: env.HOST_IP,
    bind: env.BIND,
    log,
  });
  const stop = () => {
    server.stop();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  process.on('SIGHUP', stop);
  // Stopping here would end a game in the middle of a round.
  process.on('uncaughtException', e => console.error('Carrying on after an error', e));
} catch (e) {
  const busy = (e as NodeJS.ErrnoException).code === 'EADDRINUSE';
  console.error(busy ? 'That port is busy. Sofa Party may already be running.' : e instanceof Error ? e.message : e);
  process.exit(1);
}
