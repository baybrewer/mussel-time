import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, formatDate, formatHour, formatMonth, formatTime, localDateOf, startOfLocalDay } from '../src/domain/time.js';

const PACIFIC = 'America/Los_Angeles';

test('a time on 2027-03-13 shows PST and one after the change on 2027-03-14 shows PDT', () => {
  assert.equal(formatTime(Date.UTC(2027, 2, 13, 20, 0), PACIFIC), '12:00 PM PST');
  assert.equal(formatTime(Date.UTC(2027, 2, 14, 9, 59), PACIFIC), '1:59 AM PST');
  assert.equal(formatTime(Date.UTC(2027, 2, 14, 10, 0), PACIFIC), '3:00 AM PDT');
  assert.equal(formatTime(Date.UTC(2027, 2, 14, 20, 0), PACIFIC), '1:00 PM PDT');
});

test('a date is the calendar date at the location, not in UTC', () => {
  const eveningOfThe26thInCalifornia = Date.UTC(2026, 11, 27, 0, 12);
  assert.equal(localDateOf(eveningOfThe26thInCalifornia, PACIFIC), '2026-12-26');
  assert.equal(formatDate('2026-12-26'), 'Sat, Dec 26');
  assert.equal(formatMonth('2026-12-26'), 'December 2026');
});

test('calendar dates step across month and year ends', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(addDays('2026-12-10', 30), '2027-01-09');
});

test('a local day starts at local midnight, and the spring-forward day is 23 hours long', () => {
  assert.equal(startOfLocalDay('2026-12-26', PACIFIC), Date.UTC(2026, 11, 26, 8, 0));
  assert.equal(startOfLocalDay('2027-03-14', PACIFIC), Date.UTC(2027, 2, 14, 8, 0));
  assert.equal(startOfLocalDay('2027-03-15', PACIFIC), Date.UTC(2027, 2, 15, 7, 0));
  assert.equal(startOfLocalDay('2027-06-21', 'Asia/Tokyo'), Date.UTC(2027, 5, 20, 15, 0));
});

test('an hour label names the hour at the location', () => {
  assert.equal(formatHour(Date.UTC(2026, 11, 26, 20, 0), PACIFIC), '12 PM');
  assert.equal(formatHour(Date.UTC(2026, 11, 26, 8, 0), PACIFIC), '12 AM');
});
