// Reads CHANGELOG.md. The first paragraph under a version is what players see in the update popup.
import { readFileSync } from 'node:fs';

export function changesFor(version) {
  const parts = readFileSync('CHANGELOG.md', 'utf8').replaceAll('\r\n', '\n').split(/^## /m),
    part = parts.find(p => p.split('\n', 1)[0].trim() === version);
  if (!part) return null;
  const text = part.slice(part.indexOf('\n')).trim();
  return {
    text,
    note: text
      .split(/\n\s*\n/)[0]
      .replace(/\s+/g, ' ')
      .trim(),
  };
}
