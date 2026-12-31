// Bundles the desktop app's programs into out/. launcher.mjs is the fixed part that people install, main.mjs is the
// game's own program (electron/main.ts and the server it starts), which every update replaces.
import { readFileSync, rmSync } from 'node:fs';
import { build } from 'esbuild';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
rmSync('out', { recursive: true, force: true });
await build({
  entryPoints: { launcher: 'electron/launcher.ts', main: 'electron/main.ts' },
  outdir: 'out',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  define: {
    SOFA_SHELL: JSON.stringify(pkg.sofa.shell),
    SOFA_HOME: JSON.stringify(pkg.homepage),
    SOFA_KEY: JSON.stringify(readFileSync('electron/update-key.pub', 'utf8').trim()),
  },
  // `ws` speeds itself up with these two when they are installed. They are not, and it works without them.
  external: ['electron', 'bufferutil', 'utf-8-validate'],
  // `ws` is written with require(), which a bundled module file does not have unless it is created.
  banner: {
    js: "import { createRequire as sofaRequire } from 'node:module';\nconst require = sofaRequire(import.meta.url);",
  },
  logLevel: 'warning',
});
