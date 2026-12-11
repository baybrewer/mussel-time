import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withVersionedAssets } from '../scripts/publish.mjs';

const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('the published page loads its stylesheet and script from a folder named for the version', () => {
  const published = withVersionedAssets(page, 'v/abc1234');
  assert.ok(published.includes('<link rel="stylesheet" href="v/abc1234/styles.css">'));
  assert.ok(published.includes("from './v/abc1234/src/ui/app.js';"));
});

test('the published page keeps no address a browser may still hold an old copy of', () => {
  const published = withVersionedAssets(page, 'v/abc1234');
  assert.equal(published.includes('href="styles.css"'), false);
  assert.equal(published.includes("'./src/ui/app.js'"), false);
});

test('publishing stops when the page no longer names the stylesheet or script as expected', () => {
  assert.throws(() => withVersionedAssets('<html><body>No assets here.</body></html>', 'v/abc1234'), /styles\.css/);
});
