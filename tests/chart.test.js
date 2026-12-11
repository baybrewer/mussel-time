import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLocation } from '../src/config/locations.js';
import { rulesFor } from '../src/config/regulations.js';
import { parsePredictions } from '../src/domain/tides.js';
import { findWindows } from '../src/domain/windows.js';
import { buildDayView, dayTableRows, describeChart, fitLabel, lowLabelText, placeSunLabels, sunLabelTexts } from '../src/ui/chart.js';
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

test('the label at the low point gives the height, then the clock time', () => {
  assert.equal(lowLabelText(december26Window, location.timeZone), 'Low: -1.4 ft @ 4:12 PM');
  assert.equal(
    lowLabelText({ heightFt: -1.0, lowMs: Date.UTC(2026, 11, 23, 22, 47) }, location.timeZone),
    'Low: -1.0 ft @ 2:47 PM',
  );
});

test('the labels at the top of the plot name sunrise and sunset with their clock times', () => {
  assert.deepEqual(sunLabelTexts(december26, location.timeZone), {
    sunrise: 'Sunrise 7:23 AM',
    sunset: 'Sunset 4:58 PM',
  });
});

// A 390px phone leaves the drawing 330px wide.
const PHONE_DRAWING = { minX: 0, maxX: 330 };

test('a label that fits where it is wanted stays there', () => {
  assert.equal(fitLabel({ preferredLeft: 60, width: 190, ...PHONE_DRAWING }), 60);
});

test('a label that would be cut off at either edge of a phone is moved back inside', () => {
  // The low-tide label centred on a 4:55 PM low would run from 151 to 341.
  assert.equal(fitLabel({ preferredLeft: 151, width: 190, ...PHONE_DRAWING }), 140);
  assert.equal(fitLabel({ preferredLeft: -15, width: 190, ...PHONE_DRAWING }), 0);
});

const SUN_LABEL_WIDTHS = { sunriseWidth: 128, sunsetWidth: 135, gap: 6 };

test('with room to spare, sunrise is written left of its line and sunset right of its line', () => {
  assert.deepEqual(
    placeSunLabels({ sunriseX: 400, sunsetX: 800, minX: 0, maxX: 1100, ...SUN_LABEL_WIDTHS }),
    { sunriseLeft: 266, sunsetLeft: 806 },
  );
});

test('on a phone on a short winter day both labels stay inside the plot and clear of each other', () => {
  // Sunrise 7:21 AM and sunset 4:55 PM: the sunset label would end at 387 if it started right of its line.
  assert.deepEqual(placeSunLabels({ sunriseX: 146, sunsetX: 246, ...PHONE_DRAWING, ...SUN_LABEL_WIDTHS }), {
    sunriseLeft: 12,
    sunsetLeft: 195,
  });
});

test('a sunrise label with no room left of its line starts at the edge', () => {
  assert.deepEqual(placeSunLabels({ sunriseX: 100, sunsetX: 290, ...PHONE_DRAWING, ...SUN_LABEL_WIDTHS }), {
    sunriseLeft: 0,
    sunsetLeft: 195,
  });
});

test('when the sunset label is held at the right edge, the sunrise label moves left to keep the gap', () => {
  // Sunrise would end at 194, one pixel short of the sunset label at 195.
  assert.deepEqual(placeSunLabels({ sunriseX: 200, sunsetX: 215, ...PHONE_DRAWING, ...SUN_LABEL_WIDTHS }), {
    sunriseLeft: 61,
    sunsetLeft: 195,
  });
});

test('when the sunrise label is held at the left edge, the sunset label moves right to keep the gap', () => {
  assert.deepEqual(placeSunLabels({ sunriseX: 100, sunsetX: 110, ...PHONE_DRAWING, ...SUN_LABEL_WIDTHS }), {
    sunriseLeft: 0,
    sunsetLeft: 134,
  });
});
