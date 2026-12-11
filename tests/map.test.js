import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapUrlsFor } from '../src/domain/map.js';

const PILLAR_POINT = { lat: 37.495, lng: -122.497 };

test('the embedded map shows a box about 2.8 km across with a marker on the location', () => {
  // 0.0125 degrees of latitude is 1.39 km; at 37.495 N the same distance is 0.0158 degrees of longitude.
  assert.equal(
    mapUrlsFor(PILLAR_POINT).embedUrl,
    'https://www.openstreetmap.org/export/embed.html?bbox=-122.5128,37.4825,-122.4812,37.5075&layer=mapnik&marker=37.495,-122.497',
  );
});

test('"Open in Maps" goes to the same point on the full map', () => {
  assert.equal(
    mapUrlsFor(PILLAR_POINT).openUrl,
    'https://www.openstreetmap.org/?mlat=37.495&mlon=-122.497#map=15/37.495/-122.497',
  );
});

test('the box keeps its width on the ground nearer the pole and south of the equator', () => {
  // cos(60 degrees) is 0.5, so the same distance spans twice the longitude: 0.025 degrees.
  assert.equal(
    mapUrlsFor({ lat: 60, lng: 10 }).embedUrl,
    'https://www.openstreetmap.org/export/embed.html?bbox=9.975,59.9875,10.025,60.0125&layer=mapnik&marker=60,10',
  );
  assert.equal(
    mapUrlsFor({ lat: -60, lng: -10 }).embedUrl,
    'https://www.openstreetmap.org/export/embed.html?bbox=-10.025,-60.0125,-9.975,-59.9875&layer=mapnik&marker=-60,-10',
  );
});
