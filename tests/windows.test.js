import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocation } from '../src/config/locations.js';
import { rulesFor } from '../src/config/regulations.js';
import { sunTimes } from '../src/domain/sun.js';
import { parsePredictions } from '../src/domain/tides.js';
import { formatTime } from '../src/domain/time.js';
import { closureOn, findWindows, tierForLow } from '../src/domain/windows.js';
import { loadNoaaFixture } from './fixtures.js';

const { location } = resolveLocation('pillar-point');
const rules = rulesFor('california');
const { thresholds } = rules;
const timeAt = (instantMs) => formatTime(instantMs, location.timeZone);

test('a low at or below -1.8 ft is a best tide', () => {
  assert.equal(tierForLow(-1.8, thresholds), 'best');
  assert.equal(tierForLow(-1.81, thresholds), 'best');
  assert.equal(tierForLow(-2.4, thresholds), 'best');
});

test('a low above -1.8 ft down to and including -1.0 ft is a good tide', () => {
  assert.equal(tierForLow(-1.79, thresholds), 'good');
  assert.equal(tierForLow(-1.4, thresholds), 'good');
  assert.equal(tierForLow(-1.0, thresholds), 'good');
});

test('a low above -1.0 ft is not a candidate', () => {
  assert.equal(tierForLow(-0.99, thresholds), null);
  assert.equal(tierForLow(0, thresholds), null);
  assert.equal(tierForLow(2.6, thresholds), null);
});

const fixtureEvents = parsePredictions(loadNoaaFixture());
const christmasWeek = {
  events: fixtureEvents,
  location,
  rules,
  firstDate: '2026-12-22',
  lastDate: '2026-12-28',
  nowMs: Date.UTC(2026, 11, 22, 8, 0),
};

test('the fixture week has four daylight windows, tiered by their low', () => {
  const { windows } = findWindows(christmasWeek);
  assert.deepEqual(
    windows.map((window) => [window.localDate, window.tier, window.heightFt, timeAt(window.lowMs)]),
    [
      ['2026-12-23', 'good', -1.012, '1:52 PM PST'],
      ['2026-12-24', 'good', -1.497, '2:38 PM PST'],
      ['2026-12-25', 'best', -1.903, '3:24 PM PST'],
      ['2026-12-26', 'good', -1.402, '4:12 PM PST'],
    ],
  );
});

test('a minus tide after sunset is counted, not listed', () => {
  const { windows, afterDarkCount } = findWindows(christmasWeek);
  assert.equal(afterDarkCount, 1);
  assert.ok(!windows.some((window) => window.localDate === '2026-12-27'));
});

test('a low exactly at sunrise or sunset still counts as daylight; a minute outside does not', () => {
  const { sunriseMs, sunsetMs } = sunTimes({ lat: location.lat, lng: location.lng, isoDate: '2026-12-26' });
  const lowAt = (instantMs) => ({
    ...christmasWeek,
    events: [{ instantMs, heightFt: -1.2, type: 'L' }],
  });
  assert.equal(findWindows(lowAt(sunriseMs)).windows.length, 1);
  assert.equal(findWindows(lowAt(sunsetMs)).windows.length, 1);
  assert.deepEqual(findWindows(lowAt(sunriseMs - 60000)), { windows: [], afterDarkCount: 1 });
  assert.deepEqual(findWindows(lowAt(sunsetMs + 60000)), { windows: [], afterDarkCount: 1 });
});

test('a high tide is never a candidate, whatever its height', () => {
  const impossiblyLowHigh = [{ instantMs: Date.UTC(2026, 11, 26, 20, 0), heightFt: -2.5, type: 'H' }];
  assert.deepEqual(findWindows({ ...christmasWeek, events: impossiblyLowHigh }), { windows: [], afterDarkCount: 0 });
});

test('a window runs from 90 minutes before the low to 60 minutes after it', () => {
  const christmasEve = findWindows(christmasWeek).windows[1];
  assert.equal(timeAt(christmasEve.startMs), '1:08 PM PST');
  assert.equal(timeAt(christmasEve.endMs), '3:38 PM PST');
});

test('a window ends at sunset when the low is less than 60 minutes before it', () => {
  const december26 = findWindows(christmasWeek).windows[3];
  assert.equal(timeAt(december26.startMs), '2:42 PM PST');
  assert.equal(december26.endMs, december26.sunsetMs);
  assert.ok(december26.sunsetMs < december26.lowMs + 60 * 60000);
});

test('a window starts at sunrise when the low is less than 90 minutes after it', () => {
  const earlyLow = [{ instantMs: Date.UTC(2026, 11, 26, 15, 40), heightFt: -1.2, type: 'L' }];
  const [window] = findWindows({ ...christmasWeek, events: earlyLow }).windows;
  assert.equal(window.startMs, window.sunriseMs);
  assert.equal(timeAt(window.endMs), '8:40 AM PST');
});

test('each window carries the sunrise and sunset of its own local date', () => {
  const december26 = findWindows(christmasWeek).windows[3];
  const expected = sunTimes({ lat: location.lat, lng: location.lng, isoDate: '2026-12-26' });
  assert.equal(december26.sunriseMs, expected.sunriseMs);
  assert.equal(december26.sunsetMs, expected.sunsetMs);
});

test('the annual quarantine closes May 1 through October 31, inclusive, every year', () => {
  const label = 'Annual mussel quarantine (CDPH)';
  assert.equal(closureOn('2027-04-30', rules), null);
  assert.equal(closureOn('2027-05-01', rules).label, label);
  assert.equal(closureOn('2027-07-15', rules).label, label);
  assert.equal(closureOn('2027-10-31', rules).label, label);
  assert.equal(closureOn('2027-11-01', rules), null);
  assert.equal(closureOn('2031-08-09', rules).label, label);
  assert.equal(closureOn('2026-12-26', rules), null);
});

test('a dated advisory closes its own inclusive span of local dates', () => {
  const earlyStart = {
    start: '2027-04-20',
    end: '2027-04-30',
    label: 'Quarantine started early (CDPH)',
    url: 'https://example.test/advisory',
  };
  const rulesWithAdvisory = { ...rules, advisories: [earlyStart] };
  assert.equal(closureOn('2027-04-19', rulesWithAdvisory), null);
  assert.equal(closureOn('2027-04-20', rulesWithAdvisory).label, 'Quarantine started early (CDPH)');
  assert.equal(closureOn('2027-04-30', rulesWithAdvisory).label, 'Quarantine started early (CDPH)');
  assert.equal(closureOn('2027-04-20', rulesWithAdvisory).url, 'https://example.test/advisory');
});

test('a window is closed by the date at the location, not the UTC date', () => {
  // 5:30 PM PDT on October 31 is already November 1 in UTC.
  const halloweenLow = [{ instantMs: Date.UTC(2027, 10, 1, 0, 30), heightFt: -1.3, type: 'L' }];
  const { windows } = findWindows({
    ...christmasWeek,
    events: halloweenLow,
    firstDate: '2027-10-30',
    lastDate: '2027-11-02',
    nowMs: Date.UTC(2027, 9, 30, 8, 0),
  });
  assert.equal(windows[0].localDate, '2027-10-31');
  assert.equal(windows[0].closure.label, 'Annual mussel quarantine (CDPH)');
});

test('winter windows are open', () => {
  assert.ok(findWindows(christmasWeek).windows.every((window) => window.closure === null));
});

test('only tides on local dates inside the chosen range are considered', () => {
  const twoDays = findWindows({ ...christmasWeek, firstDate: '2026-12-24', lastDate: '2026-12-25' });
  assert.deepEqual(twoDays.windows.map((window) => window.localDate), ['2026-12-24', '2026-12-25']);
  assert.equal(twoDays.afterDarkCount, 0);
});

test('a window that has already ended today is left out; one still running stays', () => {
  const justAfterChristmasEveWindow = Date.UTC(2026, 11, 24, 23, 39);
  const duringChristmasEveWindow = Date.UTC(2026, 11, 24, 23, 0);
  const datesFrom = (nowMs) => findWindows({ ...christmasWeek, nowMs }).windows.map((window) => window.localDate);
  assert.deepEqual(datesFrom(justAfterChristmasEveWindow), ['2026-12-25', '2026-12-26']);
  assert.deepEqual(datesFrom(duringChristmasEveWindow), ['2026-12-24', '2026-12-25', '2026-12-26']);
});

test('an after-dark tide that has already passed is not counted', () => {
  const afterThe27thLow = Date.UTC(2026, 11, 28, 2, 0);
  assert.equal(findWindows({ ...christmasWeek, nowMs: afterThe27thLow }).afterDarkCount, 0);
});
