import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocation } from '../src/config/locations.js';
import { rulesFor } from '../src/config/regulations.js';
import { parsePredictions } from '../src/domain/tides.js';
import { findWindows } from '../src/domain/windows.js';
import {
  buildCalendarMonths,
  CALENDAR_LEGEND,
  describeCalendarRange,
  describeNoOpenDays,
  pageOfMonths,
} from '../src/ui/calendar.js';
import { loadNoaaFixture } from './fixtures.js';

const { location } = resolveLocation('pillar-point');
const rules = rulesFor('california');
const threeMonths = { firstDate: '2026-12-22', lastDate: '2027-03-22' };

// Dec 23 good, Dec 24 good, Dec 25 best, Dec 26 good.
const fixtureWindows = findWindows({
  events: parsePredictions(loadNoaaFixture()),
  location,
  rules,
  ...threeMonths,
  nowMs: Date.UTC(2026, 11, 22, 8, 0),
}).windows;

const calendarFor = (overrides = {}) =>
  buildCalendarMonths({
    windows: fixtureWindows,
    ...threeMonths,
    todayDate: '2026-12-22',
    timeZone: location.timeZone,
    ...overrides,
  });

const daysOf = (months) => months.flatMap((month) => month.weeks.flat()).filter((day) => day !== null);
const dayNumbersOf = (month) => month.weeks.map((week) => week.map((day) => day?.dayNumber ?? null));

test('every month from today to the same date three months later gets a grid', () => {
  assert.deepEqual(
    calendarFor().map((month) => month.name),
    ['December 2026', 'January 2027', 'February 2027', 'March 2027'],
  );
  assert.deepEqual(
    calendarFor({ firstDate: '2026-11-30', lastDate: '2027-02-28', todayDate: '2026-11-30' }).map((month) => month.name),
    ['November 2026', 'December 2026', 'January 2027', 'February 2027'],
  );
});

test('December 2026 starts on a Tuesday under Sunday-first weekday columns', () => {
  const [december] = calendarFor();
  assert.deepEqual(dayNumbersOf(december), [
    [null, null, 1, 2, 3, 4, 5],
    [6, 7, 8, 9, 10, 11, 12],
    [13, 14, 15, 16, 17, 18, 19],
    [20, 21, 22, 23, 24, 25, 26],
    [27, 28, 29, 30, 31, null, null],
  ]);
});

test('February 2027 is four full weeks with a blank Sunday before the 1st', () => {
  const february = calendarFor()[2];
  assert.deepEqual(dayNumbersOf(february), [
    [null, 1, 2, 3, 4, 5, 6],
    [7, 8, 9, 10, 11, 12, 13],
    [14, 15, 16, 17, 18, 19, 20],
    [21, 22, 23, 24, 25, 26, 27],
    [28, null, null, null, null, null, null],
  ]);
});

test('days before today and after the last date are in the grid but outside the range', () => {
  const days = daysOf(calendarFor());
  const outside = days.filter((day) => !day.inRange).map((day) => day.isoDate);
  assert.equal(outside.length, 21 + 9);
  assert.equal(outside[0], '2026-12-01');
  assert.equal(outside[20], '2026-12-21');
  assert.equal(outside[21], '2027-03-23');
  assert.equal(outside.at(-1), '2027-03-31');
});

test('only today is flagged as today', () => {
  const flagged = daysOf(calendarFor({ todayDate: '2026-12-24' })).filter((day) => day.isToday);
  assert.deepEqual(
    flagged.map((day) => day.isoDate),
    ['2026-12-24'],
  );
});

const QUARANTINE = { label: 'Annual mussel quarantine (CDPH)', url: 'https://example.test/quarantine' };
const marksOf = (months) =>
  daysOf(months)
    .filter((day) => day.mark)
    .map((day) => [day.isoDate, day.mark.tier]);
const dayOn = (months, isoDate) => daysOf(months).find((day) => day.isoDate === isoDate);

test('a day with an open window is marked with its tier, and every other day is plain', () => {
  assert.deepEqual(marksOf(calendarFor()), [
    ['2026-12-23', 'good'],
    ['2026-12-24', 'good'],
    ['2026-12-25', 'best'],
    ['2026-12-26', 'good'],
  ]);
});

test('a day whose window falls in a closure is marked closed instead of with a tier', () => {
  const christmasClosed = fixtureWindows.map((window) =>
    window.localDate === '2026-12-25' ? { ...window, closure: QUARANTINE } : window,
  );
  assert.deepEqual(marksOf(calendarFor({ windows: christmasClosed })), [
    ['2026-12-23', 'good'],
    ['2026-12-24', 'good'],
    ['2026-12-25', 'closed'],
    ['2026-12-26', 'good'],
  ]);
});

test('a window on a day outside the range leaves that day unmarked', () => {
  const months = calendarFor({ firstDate: '2026-12-24', lastDate: '2026-12-25', todayDate: '2026-12-24' });
  assert.deepEqual(marksOf(months), [
    ['2026-12-24', 'good'],
    ['2026-12-25', 'best'],
  ]);
  assert.equal(dayOn(months, '2026-12-23').inRange, false);
  assert.equal(dayOn(months, '2026-12-26').inRange, false);
});

test('a day with two windows is marked for the lower tide, and selecting it picks that window', () => {
  const morningLow = { ...fixtureWindows[0], lowMs: fixtureWindows[0].lowMs - 12 * 3600000, heightFt: -1.85, tier: 'best' };
  const { mark } = dayOn(calendarFor({ windows: [morningLow, ...fixtureWindows] }), '2026-12-23');
  assert.equal(mark.tier, 'best');
  assert.equal(mark.window, morningLow);

  const shallowerMorningLow = { ...morningLow, heightFt: -1.0, tier: 'good' };
  const unchanged = dayOn(calendarFor({ windows: [shallowerMorningLow, ...fixtureWindows] }), '2026-12-23');
  assert.equal(unchanged.mark.window, fixtureWindows[0]);
});

test('the name of a marked day says the date, the status and the low', () => {
  const months = calendarFor();
  assert.equal(dayOn(months, '2026-12-23').mark.label, 'Wed, Dec 23: good, low -1.0 ft at 1:52 PM PST');
  assert.equal(dayOn(months, '2026-12-25').mark.label, 'Fri, Dec 25: best, low -1.9 ft at 3:24 PM PST');
});

test('the name of a closed day says it is closed, by which rule, and the low', () => {
  const christmasEveClosed = fixtureWindows.map((window) =>
    window.localDate === '2026-12-24' ? { ...window, closure: QUARANTINE } : window,
  );
  assert.equal(
    dayOn(calendarFor({ windows: christmasEveClosed }), '2026-12-24').mark.label,
    'Thu, Dec 24: closed, Annual mussel quarantine (CDPH), low -1.5 ft at 2:38 PM PST',
  );
});

test('an open day carries its low to one decimal and the ring colour for that height', () => {
  const lows = [-1.0, -1.5, -2.0, -2.3].map((heightFt, index) => ({ ...fixtureWindows[index], heightFt }));
  const marks = daysOf(calendarFor({ windows: lows }))
    .filter((day) => day.mark)
    .map((day) => [day.isoDate, day.mark.height, day.mark.ringColour]);
  assert.deepEqual(marks, [
    ['2026-12-23', '-1.0', '#f28c1e'],
    ['2026-12-24', '-1.5', '#88952e'],
    ['2026-12-25', '-2.0', '#1e9e3e'],
    ['2026-12-26', '-2.3', '#1e9e3e'],
  ]);
});

test('a closed day carries its low but no ring colour', () => {
  const christmasClosed = fixtureWindows.map((window) =>
    window.localDate === '2026-12-25' ? { ...window, closure: QUARANTINE } : window,
  );
  const { mark } = dayOn(calendarFor({ windows: christmasClosed }), '2026-12-25');
  assert.equal(mark.height, '-1.9');
  assert.equal(mark.ringColour, null);
});

test('beside the colour scale, the key names the three other marks a person can see', () => {
  assert.deepEqual(
    CALENDAR_LEGEND.map((item) => item.label),
    ['Closed', 'Today', 'Shown in chart'],
  );
});

test('months on screen with a circled day need no sentence', () => {
  assert.equal(describeNoOpenDays(calendarFor()), null);
  assert.equal(describeNoOpenDays(calendarFor().slice(0, 1)), null);
});

test('one month on screen with no marked day says that month has no open days', () => {
  const [december, january] = calendarFor();
  assert.equal(describeNoOpenDays([january]), 'No open days in January 2027.');
  assert.equal(describeNoOpenDays([december]), null);
});

test('several months on screen with no marked day are named from first to last', () => {
  assert.equal(
    describeNoOpenDays(calendarFor().slice(1)),
    'No open days from January 2027 to March 2027.',
  );
});

test('months whose only marked days are closed still say there are no open days', () => {
  const closedWindows = fixtureWindows.map((window) => ({ ...window, closure: QUARANTINE }));
  assert.equal(
    describeNoOpenDays(calendarFor({ windows: closedWindows }).slice(0, 2)),
    'No open days from December 2026 to January 2027.',
  );
});

test('the note under the key says how far the calendar reaches and that marked days can be tapped', () => {
  assert.equal(
    describeCalendarRange('2027-12-11'),
    'Tap a marked day to see its tide chart. Today through Sat, Dec 11, 2027.',
  );
});

// Today is December 11, 2026: thirteen grids, December 2026 to December 2027.
const yearAhead = calendarFor({ windows: [], firstDate: '2026-12-11', lastDate: '2027-12-11', todayDate: '2026-12-11' });
const pageAt = (firstIndex, monthsPerPage) => {
  const page = pageOfMonths(yearAhead, { firstIndex, monthsPerPage });
  return { ...page, months: page.months.map((month) => month.name) };
};

test('a phone starts on the current month alone, with nothing earlier to go to', () => {
  assert.deepEqual(pageAt(0, 1), {
    firstIndex: 0,
    months: ['December 2026'],
    label: 'December 2026',
    canGoEarlier: false,
    canGoLater: true,
  });
});

test('a wide screen shows three months side by side and names the first and last', () => {
  assert.deepEqual(pageAt(0, 3), {
    firstIndex: 0,
    months: ['December 2026', 'January 2027', 'February 2027'],
    label: 'December 2026 to February 2027',
    canGoEarlier: false,
    canGoLater: true,
  });
});

test('one step later moves the months on screen by one month, whatever the width', () => {
  assert.deepEqual(pageAt(1, 1).months, ['January 2027']);
  assert.deepEqual(pageAt(1, 2).months, ['January 2027', 'February 2027']);
  const threeUp = pageAt(1, 3);
  assert.deepEqual(threeUp.months, ['January 2027', 'February 2027', 'March 2027']);
  assert.equal(threeUp.canGoEarlier, true);
  assert.equal(threeUp.canGoLater, true);
});

test('the last page ends on the month twelve months ahead, with nothing later to go to', () => {
  assert.deepEqual(pageAt(12, 1), {
    firstIndex: 12,
    months: ['December 2027'],
    label: 'December 2027',
    canGoEarlier: true,
    canGoLater: false,
  });
  assert.deepEqual(pageAt(10, 3).months, ['October 2027', 'November 2027', 'December 2027']);
  assert.equal(pageAt(10, 3).canGoLater, false);
});

test('a page that would run past either end of the year is pulled back inside it', () => {
  // A phone on its last month is turned sideways and now fits three.
  assert.deepEqual(pageAt(12, 3).months, ['October 2027', 'November 2027', 'December 2027']);
  assert.equal(pageAt(12, 3).firstIndex, 10);
  assert.equal(pageAt(-1, 2).firstIndex, 0);
});

test('every month of the year ahead can be reached by pressing Later, at every width', () => {
  for (const monthsPerPage of [1, 2, 3]) {
    const seen = new Set();
    let page = pageAt(0, monthsPerPage);
    let presses = 0;
    for (;;) {
      for (const name of page.months) seen.add(name);
      if (!page.canGoLater) break;
      page = pageAt(page.firstIndex + 1, monthsPerPage);
      presses += 1;
    }
    assert.equal(seen.size, 13);
    assert.equal(presses, 13 - monthsPerPage);
  }
});
