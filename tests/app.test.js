import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateRangeFrom,
  describeSavedCopy,
  describeUnknownLocation,
  readPageSettings,
  RANGE_DAY_OPTIONS,
} from '../src/ui/app.js';

const HOUR_MS = 3600000;

test('the range choices are 30, 90, 180 and 360 days', () => {
  assert.deepEqual(RANGE_DAY_OPTIONS, [30, 90, 180, 360]);
});

test('with no query the page shows Pillar Point for 30 days', () => {
  const settings = readPageSettings('');
  assert.equal(settings.location.id, 'pillar-point');
  assert.equal(settings.unknownLocationId, null);
  assert.equal(settings.days, 30);
});

test('?days= picks one of the offered ranges', () => {
  assert.equal(readPageSettings('?days=90').days, 90);
  assert.equal(readPageSettings('?days=360').days, 360);
});

test('?days=abc and other values that are not on offer fall back to 30', () => {
  assert.equal(readPageSettings('?days=abc').days, 30);
  assert.equal(readPageSettings('?days=').days, 30);
  assert.equal(readPageSettings('?days=45').days, 30);
  assert.equal(readPageSettings('?days=90abc').days, 30);
  assert.equal(readPageSettings('?days=-90').days, 30);
  assert.equal(readPageSettings('?days=9e1').days, 30);
});

test('an unknown ?loc falls back to Pillar Point and keeps the bad value for the notice', () => {
  const settings = readPageSettings('?loc=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E&days=90');
  assert.equal(settings.location.id, 'pillar-point');
  assert.equal(settings.unknownLocationId, '<img src=x onerror=alert(1)>');
  assert.equal(settings.days, 90);
});

test('the unknown-location notice names the bad value as plain text', () => {
  assert.equal(
    describeUnknownLocation('<img src=x onerror=alert(1)>', 'Pillar Point'),
    'There is no location called "<img src=x onerror=alert(1)>". Showing Pillar Point instead.',
  );
});

test('the range starts on today\'s date at the location, not in UTC', () => {
  // 10:30 PM PST on December 10 is already December 11 in UTC.
  const lateEveningInCalifornia = Date.UTC(2026, 11, 11, 6, 30);
  assert.deepEqual(dateRangeFrom(lateEveningInCalifornia, 30, 'America/Los_Angeles'), {
    firstDate: '2026-12-10',
    lastDate: '2027-01-08',
  });
});

test('a saved copy is described with its age', () => {
  const nowMs = Date.UTC(2026, 11, 12, 0, 0);
  const note = (ageMs) => describeSavedCopy(nowMs - ageMs, nowMs);
  assert.equal(
    note(26 * HOUR_MS),
    'NOAA could not be reached, so these are tide predictions saved 26 hours ago. Some dates may be missing.',
  );
  assert.equal(
    note(1.4 * HOUR_MS),
    'NOAA could not be reached, so these are tide predictions saved 1 hour ago. Some dates may be missing.',
  );
  assert.equal(
    note(20 * 60000),
    'NOAA could not be reached, so these are tide predictions saved less than an hour ago. Some dates may be missing.',
  );
  assert.equal(
    note(72 * HOUR_MS),
    'NOAA could not be reached, so these are tide predictions saved 3 days ago. Some dates may be missing.',
  );
});
