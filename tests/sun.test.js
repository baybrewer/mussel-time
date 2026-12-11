import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunTimes } from '../src/domain/sun.js';

const PILLAR_POINT = { lat: 37.495, lng: -122.497 };
const FIVE_MINUTES_MS = 5 * 60 * 1000;

function assertWithinFiveMinutes(actualMs, expectedMs, label) {
  const differenceMs = Math.abs(actualMs - expectedMs);
  assert.ok(differenceMs <= FIVE_MINUTES_MS, `${label} is ${Math.round(differenceMs / 60000)} min off`);
}

test('winter solstice 2026 at Pillar Point: sunrise 7:21 AM PST, sunset 4:54 PM PST', () => {
  const { sunriseMs, sunsetMs } = sunTimes({ ...PILLAR_POINT, isoDate: '2026-12-21' });
  assertWithinFiveMinutes(sunriseMs, Date.UTC(2026, 11, 21, 15, 21), 'sunrise');
  assertWithinFiveMinutes(sunsetMs, Date.UTC(2026, 11, 22, 0, 54), 'sunset');
});

test('summer solstice 2027 at Pillar Point: sunrise 5:48 AM PDT, sunset 8:34 PM PDT', () => {
  const { sunriseMs, sunsetMs } = sunTimes({ ...PILLAR_POINT, isoDate: '2027-06-21' });
  assertWithinFiveMinutes(sunriseMs, Date.UTC(2027, 5, 21, 12, 48), 'sunrise');
  assertWithinFiveMinutes(sunsetMs, Date.UTC(2027, 5, 22, 3, 34), 'sunset');
});
