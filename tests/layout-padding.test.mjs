import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('planner content uses compact padding while keeping mobile safe areas', async () => {
  const html = await read('src/app/app.component.html');
  const main = html.match(/<main class="([^"]+)"\s*><router-outlet\s*\/>/)?.[1] ?? '';
  assert.match(main, /(?:^|\s)px-3(?:\s|$)/);
  assert.match(main, /(?:^|\s)pt-3(?:\s|$)/);
  assert.match(main, /max-nav:pl-\[max\(12px,env\(safe-area-inset-left\)\)\]/);
  assert.match(main, /max-nav:pr-\[max\(12px,env\(safe-area-inset-right\)\)\]/);
  assert.match(main, /max-nav:pt-\[max\(12px,env\(safe-area-inset-top\)\)\]/);
  assert.match(main, /max-nav:pb-\[calc\(5\.5rem_\+_env\(safe-area-inset-bottom\)\)\]/);
});

test('shared cards use compact padding but retain the bare embed overrides', async () => {
  const html = await read('src/app/pages/block-frame/block-frame.component.html');
  const classes = html.match(/<article class="([^"]+)"/)?.[1] ?? '';
  assert.match(classes, /(?:^|\s)p-3(?:\s|$)/);
  assert.match(classes, /data-bare:px-1/);
  assert.match(classes, /data-bare:py-2/);
});

test('settings panels and inner cards use compact padding', async () => {
  const html = await read('src/app/settings/settings-page/settings-page.component.html');
  const panels = [...html.matchAll(/<(?:section|div|article) class="([^"]*\bbg-surface\b[^"]*)"/g)].map((match) => match[1]);
  assert.ok(panels.length >= 8);
  for (const panel of panels) assert.match(panel, /(?:^|\s)p-3(?:\s|$)/);
  assert.doesNotMatch(html, /p-\[18px\]/);
});
