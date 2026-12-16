import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses plain final heh throughout the admin panel', () => {
  const root = new URL('./', import.meta.url);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((path) => /\.(tsx?|css)$/.test(path));
  const marked = /\u0647[\u200c\u200d]?[\u0654\u0674\u0621]|[\u06c0\u06c2]/u;
  const matches = [...files, '../index.html'].filter((path) => marked.test(readFileSync(new URL(path, root), 'utf8')));
  expect(matches).toEqual([]);
});
