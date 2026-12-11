import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colourForHeight, heightColourKey } from '../src/ui/heightScale.js';

test('a low of -1.0 ft is orange and -2.0 ft green', () => {
  assert.equal(colourForHeight(-1.0), '#f28c1e');
  assert.equal(colourForHeight(-2.0), '#1e9e3e');
});

test('a low between the two ends is coloured part way between them', () => {
  // From orange (242, 140, 30) to green (30, 158, 62): a quarter, half and three quarters of the way.
  assert.equal(colourForHeight(-1.25), '#bd9126');
  assert.equal(colourForHeight(-1.5), '#88952e');
  assert.equal(colourForHeight(-1.75), '#539a36');
});

test('a low below -2.0 ft stays green, and one shallower than -1.0 ft stays orange', () => {
  assert.equal(colourForHeight(-2.01), '#1e9e3e');
  assert.equal(colourForHeight(-2.6), '#1e9e3e');
  assert.equal(colourForHeight(-0.9), '#f28c1e');
});

test('the key is a bar running orange to green with the two heights under it', () => {
  assert.deepEqual(heightColourKey(), {
    gradient: 'linear-gradient(to right, #f28c1e 0%, #1e9e3e 100%)',
    labels: ['-1.0 ft', '-2.0 ft'],
  });
});
