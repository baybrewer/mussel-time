import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatFeet, formatHeight, heightAt, parsePredictions, sampleCurve } from '../src/domain/tides.js';
import { loadNoaaFixture } from './fixtures.js';

test('NOAA predictions become events with a UTC instant, a height in feet and a type', () => {
  const events = parsePredictions(loadNoaaFixture());
  assert.equal(events.length, 28);
  assert.deepEqual(events[18], {
    instantMs: Date.UTC(2026, 11, 27, 0, 12),
    heightFt: -1.402,
    type: 'L',
  });
});

test('a NOAA error body is reported with NOAA\'s own message', () => {
  const errorBody = { error: { message: 'No Predictions data was found. Please make sure the Datum input is valid.' } };
  assert.throws(() => parsePredictions(errorBody), {
    name: 'TideDataError',
    message:
      'NOAA could not provide tide predictions: No Predictions data was found. Please make sure the Datum input is valid.',
  });
});

test('an empty or missing prediction list is reported', () => {
  const expected = { name: 'TideDataError', message: 'NOAA returned no tide predictions for these dates.' };
  assert.throws(() => parsePredictions({ predictions: [] }), expected);
  assert.throws(() => parsePredictions({}), expected);
  assert.throws(() => parsePredictions(null), expected);
});

test('a prediction with an unreadable time, height or type rejects the whole response', () => {
  const unreadable = (prediction) => () => parsePredictions({ predictions: [prediction] });
  assert.throws(unreadable({ t: '12/26/2026 4:12 PM', v: '-1.4', type: 'L' }), {
    name: 'TideDataError',
    message: 'NOAA sent a tide prediction this page cannot read (time "12/26/2026 4:12 PM", height "-1.4", type "L").',
  });
  assert.throws(unreadable({ t: '2026-13-41 25:99', v: '-1.4', type: 'L' }), /cannot read \(time "2026-13-41 25:99"/);
  assert.throws(unreadable({ t: '2026-12-27 00:12', v: 'low', type: 'L' }), /height "low"/);
  assert.throws(unreadable({ t: '2026-12-27 00:12', v: '', type: 'L' }), /height ""/);
  assert.throws(unreadable({ t: '2026-12-27 00:12', v: '-1.4', type: 'X' }), /type "X"/);
  assert.throws(unreadable({ v: '-1.4', type: 'L' }), /time "undefined"/);
});

test('events come back in time order even when NOAA lists them out of order', () => {
  const events = parsePredictions({
    predictions: [
      { t: '2026-12-27 00:12', v: '-1.402', type: 'L' },
      { t: '2026-12-26 17:27', v: '6.789', type: 'H' },
    ],
  });
  assert.deepEqual(events.map((event) => event.type), ['H', 'L']);
});

const MORNING_HIGH = { instantMs: Date.UTC(2026, 11, 26, 17, 27), heightFt: 6.789, type: 'H' };
const AFTERNOON_LOW = { instantMs: Date.UTC(2026, 11, 27, 0, 12), heightFt: -1.402, type: 'L' };

test('the height between two events equals each event at its own instant', () => {
  const events = [MORNING_HIGH, AFTERNOON_LOW];
  assert.equal(heightAt(events, MORNING_HIGH.instantMs), 6.789);
  assert.equal(heightAt(events, AFTERNOON_LOW.instantMs), -1.402);
});

test('the height is midway between two events at the midpoint in time', () => {
  const midpointMs = (MORNING_HIGH.instantMs + AFTERNOON_LOW.instantMs) / 2;
  assert.ok(Math.abs(heightAt([MORNING_HIGH, AFTERNOON_LOW], midpointMs) - 2.6935) < 1e-9);
});

test('the height follows a half cosine: slow near the events, fastest in the middle', () => {
  const events = [
    { instantMs: 0, heightFt: 6, type: 'H' },
    { instantMs: 6 * 3600000, heightFt: 0, type: 'L' },
    { instantMs: 12 * 3600000, heightFt: 4, type: 'H' },
  ];
  // A quarter of the way through a half cosine, (1 + cos 45 deg) / 2 of the range remains.
  assert.ok(Math.abs(heightAt(events, 1.5 * 3600000) - 5.121320343559643) < 1e-9);
  assert.ok(Math.abs(heightAt(events, 4.5 * 3600000) - 0.8786796564403572) < 1e-9);
  assert.ok(Math.abs(heightAt(events, 9 * 3600000) - 2) < 1e-9);
});

test('there is no height outside the span of the events', () => {
  assert.equal(heightAt([MORNING_HIGH, AFTERNOON_LOW], MORNING_HIGH.instantMs - 1), null);
  assert.equal(heightAt([MORNING_HIGH, AFTERNOON_LOW], AFTERNOON_LOW.instantMs + 1), null);
});

test('heights show one decimal, the unit, and a plain hyphen for negatives', () => {
  assert.equal(formatHeight(-1.402), '-1.4 ft');
  assert.equal(formatHeight(-1), '-1.0 ft');
  assert.equal(formatHeight(6.789), '6.8 ft');
  assert.equal(formatHeight(0), '0.0 ft');
});

test('a height that rounds to zero never shows a minus sign', () => {
  assert.equal(formatHeight(-0.04), '0.0 ft');
});

test('the curve for a span of time is sampled from its first instant to its last', () => {
  const events = [
    { instantMs: 0, heightFt: 6, type: 'H' },
    { instantMs: 6 * 3600000, heightFt: 0, type: 'L' },
  ];
  const points = sampleCurve(events, 0, 6 * 3600000, 3 * 3600000);
  assert.equal(points.length, 3);
  assert.equal(points[0].heightFt, 6);
  assert.ok(Math.abs(points[1].heightFt - 3) < 1e-9);
  assert.deepEqual(points[2], { instantMs: 6 * 3600000, heightFt: 0 });
});

test('the curve leaves out instants the events do not cover', () => {
  const events = [
    { instantMs: 3600000, heightFt: 6, type: 'H' },
    { instantMs: 2 * 3600000, heightFt: 0, type: 'L' },
  ];
  const points = sampleCurve(events, 0, 3 * 3600000, 3600000);
  assert.deepEqual(points.map((point) => point.instantMs), [3600000, 2 * 3600000]);
});

test('the curve includes each high and low at its own instant, so its turning points are exact', () => {
  const events = [
    { instantMs: 0, heightFt: 6, type: 'H' },
    { instantMs: 100 * 60000, heightFt: -1.4, type: 'L' },
    { instantMs: 500 * 60000, heightFt: 5, type: 'H' },
  ];
  const points = sampleCurve(events, 0, 180 * 60000, 60 * 60000);
  assert.deepEqual(points.map((point) => point.instantMs / 60000), [0, 60, 100, 120, 180]);
  assert.equal(points[2].heightFt, -1.4);
});

test('feet alone are written to one decimal with a plain hyphen for a minus tide', () => {
  assert.equal(formatFeet(-1.402), '-1.4');
  assert.equal(formatFeet(-1.012), '-1.0');
  assert.equal(formatFeet(-1.96), '-2.0');
  assert.equal(formatFeet(-0.04), '0.0');
});
