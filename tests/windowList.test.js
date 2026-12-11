import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocation } from '../src/config/locations.js';
import { rulesFor } from '../src/config/regulations.js';
import { parsePredictions } from '../src/domain/tides.js';
import { findWindows } from '../src/domain/windows.js';
import { describeAfterDark, describeSummary, describeTiers, groupByMonth, windowCardText } from '../src/ui/windowList.js';
import { loadNoaaFixture } from './fixtures.js';

const { location } = resolveLocation('pillar-point');
const rules = rulesFor('california');
const QUARANTINE = { label: 'Annual mussel quarantine (CDPH)', url: 'https://example.test/quarantine' };

function windowsFrom(nowMs) {
  return findWindows({
    events: parsePredictions(loadNoaaFixture()),
    location,
    rules,
    firstDate: '2026-12-22',
    lastDate: '2027-01-20',
    nowMs,
  }).windows;
}

const allFour = windowsFrom(Date.UTC(2026, 11, 22, 8, 0));
const summaryOf = (windows, days = 30) =>
  describeSummary({ windows, days, timeZone: location.timeZone, thresholds: rules.thresholds });

test('the summary counts the trips and names the next one', () => {
  assert.equal(
    summaryOf(allFour),
    '4 open trips in the next 30 days. Next: Wed, Dec 23, low -1.0 ft at 1:52 PM PST.',
  );
});

test('the summary for the morning of December 26', () => {
  const onlyThe26th = windowsFrom(Date.UTC(2026, 11, 26, 17, 0));
  assert.equal(summaryOf(onlyThe26th), '1 open trip in the next 30 days. Next: Sat, Dec 26, low -1.4 ft at 4:12 PM PST.');
});

test('closed windows are left out of the trip count and are never the next trip', () => {
  const firstTwoClosed = allFour.map((window, index) => (index < 2 ? { ...window, closure: QUARANTINE } : window));
  assert.equal(
    summaryOf(firstTwoClosed, 90),
    '2 open trips in the next 90 days. Next: Fri, Dec 25, low -1.9 ft at 3:24 PM PST.',
  );
});

test('when every window is closed the summary says there are no open trips', () => {
  const allClosed = allFour.map((window) => ({ ...window, closure: QUARANTINE }));
  assert.equal(
    summaryOf(allClosed, 180),
    'No open trips in the next 180 days. Every daylight minus tide in that time falls in a closure.',
  );
});

test('when no tide qualifies the summary says so with the threshold', () => {
  assert.equal(summaryOf([]), 'No daylight tide drops to -1.0 ft or lower in the next 30 days.');
});

test('after-dark tides are reported in one line, or not at all', () => {
  assert.equal(describeAfterDark(3), '3 more minus tides fall after dark');
  assert.equal(describeAfterDark(1), '1 more minus tide falls after dark');
  assert.equal(describeAfterDark(0), '');
});

test('a card shows the date, tier, low, window and sun times', () => {
  assert.deepEqual(windowCardText(allFour[3], location.timeZone), {
    date: 'Sat, Dec 26',
    tier: 'Good',
    low: 'Low: -1.4 ft at 4:12 PM PST',
    span: 'Window 2:42 PM PST to 4:58 PM PST',
    sun: 'Sunrise 7:23 AM PST, sunset 4:58 PM PST',
  });
  assert.equal(windowCardText(allFour[2], location.timeZone).tier, 'Best');
});

test('windows are grouped under their month, in order', () => {
  const januaryWindow = { ...allFour[0], localDate: '2027-01-08' };
  const groups = groupByMonth([...allFour, januaryWindow]);
  assert.deepEqual(
    groups.map((group) => [group.month, group.windows.length]),
    [
      ['December 2026', 4],
      ['January 2027', 1],
    ],
  );
});

test('the list explains what Good, Best and a window mean, from the rules in force', () => {
  assert.equal(
    describeTiers(rules),
    'Good means a low of -1.0 ft or lower; Best means -1.8 ft or lower. Each window runs from 90 minutes before the low to 60 minutes after it, kept inside daylight.',
  );
});
