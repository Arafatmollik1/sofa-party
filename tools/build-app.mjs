// Bundles the desktop app's main program (electron/main.ts and the server it starts) into one file: out/main.mjs.
import { build } from 'esbuild';

await build({
  entryPoints: ['electron/main.ts'],
  outfile: 'out/main.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // `ws` speeds itself up with these two when they are installed. They are not, and it works without them.
  external: ['electron', 'bufferutil', 'utf-8-validate'],
  // `ws` is written with require(), which a bundled module file does not have unless it is created.
  banner: {
    js: "import { createRequire as sofaRequire } from 'node:module';\nconst require = sofaRequire(import.meta.url);",
  },
  logLevel: 'warning',
});
