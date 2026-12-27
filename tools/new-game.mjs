// Starts a new game from the template in templates/game.
//   npm run new-game -- <id> "<Title>"
// Copies the template to src/games/<id>/, adds the game to src/games/index.ts and prints what to do next.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'),
  USAGE = 'npm run new-game -- <id> "<Title>"\n  for example: npm run new-game -- pillow-fight "Pillow Fight"',
  TEMPLATE = join(ROOT, 'templates/game'),
  INDEX = join(ROOT, 'src/games/index.ts');
const stop = message => {
  console.error(`${message}\n\nUsage: ${USAGE}`);
  process.exit(2);
};
const [id, ...rest] = process.argv.slice(2);
if (!id) stop('A new game needs an id.');
if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || id.length > 30)
  stop(
    `"${id}" cannot be an id. Use lowercase letters, digits and single dashes, starting with a letter, at most 30 characters.`,
  );
if (['all', 'index', 'free'].includes(id)) stop(`"${id}" is a word the tools use. Pick another id.`);
const dir = join(ROOT, 'src/games', id);
if (existsSync(dir)) stop(`src/games/${id} is already there. Pick another id, or delete that folder first.`);
const title =
  rest.join(' ').trim() ||
  id
    .split('-')
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join(' ');
if (title.length > 24) stop(`The title "${title}" is too long for the lobby. Keep it to 24 characters.`);

// Everything is checked before anything is written, so a failure leaves the project as it was.
let name = id.replace(/-(.)/g, (_, c) => c.toUpperCase());
try {
  new Function(`var ${name}`);
} catch {
  name += 'Game'; // the id is a word JavaScript keeps for itself, such as "new"
}
const index = readFileSync(INDEX, 'utf8'),
  list = /(export const GAMES\s*:\s*GameDef\[\]\s*=\s*\[)([\s\S]*?)(\])/.exec(index),
  imports = [...index.matchAll(/^import [^;]*;[ \t]*$/gm)];
if (!list || !imports.length)
  stop(
    'src/games/index.ts does not look as expected: it needs import lines and "export const GAMES: GameDef[] = [...]".',
  );
if (new RegExp(`['"]\\./${id}/index['"]`).test(index) || new RegExp(`\\b${name}\\b`).test(index))
  stop(`src/games/index.ts already mentions "${id}".`);

const format = async (file, text) => prettier.format(text, { ...(await prettier.resolveConfig(file)), filepath: file });
const quoted = `'${title.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const files = [];
for (const f of readdirSync(TEMPLATE).filter(f => f.endsWith('.ts'))) {
  const text = readFileSync(join(TEMPLATE, f), 'utf8')
    .replaceAll("'../../src/", "'../../") // the template sits one folder higher than a game does
    .replaceAll("'template-game'", `'${id}'`)
    .replaceAll("'Template Game'", () => quoted);
  files.push([join(dir, f), await format(join(dir, f), text)]);
}
const last = imports.at(-1),
  cut = last.index + last[0].length,
  withImport = `${index.slice(0, cut)}\nimport ${name} from './${id}/index';${index.slice(cut)}`,
  entries = [
    ...list[2]
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
    name,
  ].join(', '),
  registered = await format(
    INDEX,
    withImport.replace(list[0], () => `${list[1]}${entries}${list[3]}`),
  );

mkdirSync(dir);
for (const [file, text] of files) writeFileSync(file, text);
writeFileSync(INDEX, registered);

console.log(`Made "${title}" in src/games/${id}/ and added it to src/games/index.ts.

It is a small finished game already: grab the stars, ram the others to steal theirs. Play it, then change it.

  npm run dev                  then open the address it prints with /tv.html?dev=${id}&bots=6&me=1
                               (arrow keys move the first player, space is the action button)
  npm run shot -- ${id} 0 3 12   pictures of the game at those seconds, in shots/. Look at every one.
  npm run sim -- ${id}           many rounds with computer players only: must finish, must not throw
  npm run cover -- ${id}         the picture for the lobby, public/covers/${id}.jpg
  npm run check                type check and formatting

Read GAMES.md before you change the rules of the game: it lists what every game has to get right.
To throw the game away again, delete src/games/${id}/ and its two lines in src/games/index.ts.`);
