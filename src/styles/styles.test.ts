import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

// Every stylesheet on this site is global: once loaded, its rules reach the whole page, whichever screen they
// were written for. Two sheets that style the same class name therefore style each other's elements. That has
// happened twice. The realm's title block and the scroll's role titles were both `.realm-title`, and on a narrow
// screen the realm's rule lifted the four role titles out of their cards and piled them at the top of the page.
// And the Weirwood and the Waterworks both took the prefix `ww-`, so a visitor who opened both saw each restyle
// the other. Neither showed in any test, or on the screen it was written on. This holds the line.

const src = join(import.meta.dirname, '..');

function sheets(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? sheets(join(folder, entry.name)) : entry.name.endsWith('.css') ? [join(folder, entry.name)] : [],
  );
}

/** Every class name a stylesheet's selectors mention. */
function classesOf(css: string): Set<string> {
  const found = new Set<string>();
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/url\([^)]*\)/g, '');
  for (const [, selector] of bare.matchAll(/([^{}]+)\{/g)) {
    if (!selector || selector.trim().startsWith('@')) continue;
    for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) if (name) found.add(name);
  }
  return found;
}

/**
 * The class names more than one sheet may mention, and why. Each is one sheet reaching into another on purpose:
 * the realm hiding parts of the scroll while it has the screen, and the guide arranging parts of the realm.
 */
const SHARED: { [name: string]: string[] } = {
  margin: ['realm/realm.css', 'scroll/scroll.css'],
  scroll: ['realm/realm.css', 'scroll/scroll.css'],
  skip: ['realm/realm.css', 'scroll/scroll.css'],
  realm: ['guide/guide.css', 'realm/realm.css'],
  'realm-foot': ['guide/guide.css', 'realm/realm.css'],
  'realm-title': ['guide/guide.css', 'realm/realm.css'],
};

describe('the stylesheets', () => {
  const files = sheets(src);
  const where = new Map<string, string[]>();
  for (const file of files) {
    for (const name of classesOf(readFileSync(file, 'utf8'))) where.set(name, [...(where.get(name) ?? []), relative(src, file)]);
  }

  it('are all found', () => {
    expect(files.length).toBeGreaterThanOrEqual(12);
    expect(where.size).toBeGreaterThan(300);
  });

  it('never style a class name that another sheet styles, except where one reaches into another on purpose', () => {
    const shared = Object.fromEntries([...where].filter(([, sheets]) => sheets.length > 1).map(([name, sheets]) => [name, sheets.sort()]));
    expect(shared).toEqual(SHARED);
  });
});
