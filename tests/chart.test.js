import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocation } from '../src/config/locations.js';
import { rulesFor } from '../src/config/regulations.js';
import { parsePredictions } from '../src/domain/tides.js';
import { findWindows } from '../src/domain/windows.js';
import { buildDayView, dayTableRows, describeChart } from '../src/ui/chart.js';
import { loadNoaaFixture } from './fixtures.js';

const { location } = resolveLocation('pillar-point');
const rules = rulesFor('california');
const events = parsePredictions(loadNoaaFixture());
const december26 = buildDayView({ events, isoDate: '2026-12-26', location });
const [december26Window] = findWindows({
  events,
  location,
  rules,
  firstDate: '2026-12-26',
  lastDate: '2026-12-26',
  nowMs: Date.UTC(2026, 11, 26, 8, 0),
}).windows;

test('the chart day runs from local midnight to the next local midnight', () => {
  assert.equal(december26.dayStartMs, Date.UTC(2026, 11, 26, 8, 0));
  assert.equal(december26.dayEndMs, Date.UTC(2026, 11, 27, 8, 0));
  assert.equal(december26.curvePoints[0].instantMs, december26.dayStartMs);
  assert.equal(december26.curvePoints.at(-1).instantMs, december26.dayEndMs);
});

test('the curve passes through the day\'s low at its own instant', () => {
  const atLow = december26.curvePoints.find((point) => point.instantMs === Date.UTC(2026, 11, 27, 0, 12));
  assert.equal(atLow.heightFt, -1.402);
  assert.equal(Math.min(...december26.curvePoints.map((point) => point.heightFt)), atLow.heightFt);
});

test('the table lists the highs and lows of that local day as the page shows them', () => {
  assert.deepEqual(dayTableRows(december26, location.timeZone), [
    { tide: 'Low', time: '3:26 AM PST', height: '3.0 ft' },
    { tide: 'High', time: '9:27 AM PST', height: '6.8 ft' },
    { tide: 'Low', time: '4:12 PM PST', height: '-1.4 ft' },
    { tide: 'High', time: '11:30 PM PST', height: '4.7 ft' },
  ]);
});

test('the caption says in one sentence what the chart shows', () => {
  assert.equal(
    describeChart({ dayView: december26, window: december26Window, location }),
    'On Sat, Dec 26 at Pillar Point the tide falls to -1.4 ft at 4:12 PM PST; the gathering window runs 2:42 PM PST to 4:58 PM PST, between sunrise at 7:23 AM PST and sunset at 4:58 PM PST.',
  );
});

test('the caption for a closed day says harvesting is closed and why', () => {
  const closed = { ...december26Window, closure: { label: 'Annual mussel quarantine (CDPH)', url: 'https://example.test' } };
  assert.equal(
    describeChart({ dayView: december26, window: closed, location }),
    'On Sat, Dec 26 at Pillar Point the tide falls to -1.4 ft at 4:12 PM PST, but mussel harvesting is closed: Annual mussel quarantine (CDPH).',
  );
});

test('the caption for a day with no window says none is upcoming', () => {
  const december22 = buildDayView({ events, isoDate: '2026-12-22', location });
  assert.equal(
    describeChart({ dayView: december22, window: null, location }),
    'On Tue, Dec 22 at Pillar Point there is no upcoming gathering window.',
  );
});
