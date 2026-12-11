import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dateRangeFrom,
  describeSavedCopy,
  describeUnknownLocation,
  rangesFrom,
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

test('the page shows the list unless ?view=calendar asks for the calendar', () => {
  assert.equal(readPageSettings('').view, 'list');
  assert.equal(readPageSettings('?view=list').view, 'list');
  assert.equal(readPageSettings('?view=calendar').view, 'calendar');
  assert.equal(readPageSettings('?loc=pillar-point&days=90&view=calendar').view, 'calendar');
});

test('a ?view that is not on offer falls back to the list', () => {
  assert.equal(readPageSettings('?view=').view, 'list');
  assert.equal(readPageSettings('?view=grid').view, 'list');
  assert.equal(readPageSettings('?view=Calendar').view, 'list');
  assert.equal(readPageSettings('?view=calendar%20').view, 'list');
});

const PACIFIC = 'America/Los_Angeles';
// 10:30 PM PST on December 10, 2026.
const lateOnDecember10 = Date.UTC(2026, 11, 11, 6, 30);

test('the calendar runs from today to the same date three months later, whatever the list range', () => {
  for (const days of RANGE_DAY_OPTIONS) {
    assert.deepEqual(rangesFrom(lateOnDecember10, days, PACIFIC).calendar, {
      firstDate: '2026-12-10',
      lastDate: '2027-03-10',
    });
  }
  // 9:00 AM PST on November 30: there is no February 30.
  assert.equal(rangesFrom(Date.UTC(2026, 10, 30, 17, 0), 30, PACIFIC).calendar.lastDate, '2027-02-28');
});

test('the list keeps its own range beside the calendar', () => {
  assert.deepEqual(rangesFrom(lateOnDecember10, 30, PACIFIC).list, { firstDate: '2026-12-10', lastDate: '2027-01-08' });
});

test('tides are loaded once, for whichever of the list and the calendar reaches further', () => {
  const loadedThrough = (days) => rangesFrom(lateOnDecember10, days, PACIFIC).load;
  assert.deepEqual(loadedThrough(30), { firstDate: '2026-12-10', lastDate: '2027-03-10' });
  // 90 days ends on March 9, a day short of the calendar's three months.
  assert.deepEqual(loadedThrough(90), { firstDate: '2026-12-10', lastDate: '2027-03-10' });
  assert.deepEqual(loadedThrough(180), { firstDate: '2026-12-10', lastDate: '2027-06-07' });
  assert.deepEqual(loadedThrough(360), { firstDate: '2026-12-10', lastDate: '2027-12-04' });
});
