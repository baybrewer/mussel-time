import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPredictionsUrl, loadTideEvents } from '../src/data/noaa.js';
import { loadNoaaFixture } from './fixtures.js';

const HOUR_MS = 3600000;
const NOW_MS = Date.UTC(2026, 11, 10, 18, 0);

// Stands in for window.localStorage, the browser boundary this module writes to.
class MemoryStorage {
  #items = new Map();
  get length() {
    return this.#items.size;
  }
  key(index) {
    return [...this.#items.keys()][index] ?? null;
  }
  getItem(key) {
    return this.#items.has(key) ? this.#items.get(key) : null;
  }
  setItem(key, value) {
    this.#items.set(key, String(value));
  }
  removeItem(key) {
    this.#items.delete(key);
  }
}

function noaaAnswering(body, { ok = true, status = 200 } = {}) {
  const requestedUrls = [];
  const fetchImpl = async (url) => {
    requestedUrls.push(url);
    return { ok, status, json: async () => body };
  };
  return { fetchImpl, requestedUrls };
}

const noaaUnreachable = async () => {
  throw new TypeError('Failed to fetch');
};

const thirtyDays = { stationId: '9414131', firstDate: '2026-12-10', lastDate: '2027-01-08' };

test('the request URL asks NOAA for high/low predictions in GMT, feet and MLLW', () => {
  assert.equal(
    buildPredictionsUrl({ stationId: '9414131', beginDate: '2026-12-09', endDate: '2027-01-09' }),
    'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=mussel_time&begin_date=20261209&end_date=20270109&datum=MLLW&station=9414131&time_zone=gmt&units=english&interval=hilo&format=json',
  );
});

test('the request reaches one day either side of the range so the curve has neighbours', async () => {
  const { fetchImpl, requestedUrls } = noaaAnswering(loadNoaaFixture());
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: new MemoryStorage(), fetchImpl });
  assert.match(requestedUrls[0], /begin_date=20261209&end_date=20270109&/);
});

test('fresh predictions come from NOAA and are parsed into events', async () => {
  const { fetchImpl } = noaaAnswering(loadNoaaFixture());
  const result = await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: new MemoryStorage(), fetchImpl });
  assert.equal(result.source, 'network');
  assert.equal(result.events.length, 28);
  assert.equal(result.savedAtMs, NOW_MS);
});

test('a copy under 24 hours old is used without asking NOAA again', async () => {
  const storage = new MemoryStorage();
  const { fetchImpl, requestedUrls } = noaaAnswering(loadNoaaFixture());
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl });
  const later = await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS + 23 * HOUR_MS, storage, fetchImpl });
  assert.equal(requestedUrls.length, 1);
  assert.equal(later.source, 'cache');
  assert.equal(later.events.length, 28);
  assert.equal(later.savedAtMs, NOW_MS);
});

test('a copy 24 hours old is refreshed from NOAA', async () => {
  const storage = new MemoryStorage();
  const { fetchImpl, requestedUrls } = noaaAnswering(loadNoaaFixture());
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl });
  const later = await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS + 24 * HOUR_MS, storage, fetchImpl });
  assert.equal(requestedUrls.length, 2);
  assert.equal(later.source, 'network');
});

test('the cache is keyed by station and date range', async () => {
  const storage = new MemoryStorage();
  const { fetchImpl, requestedUrls } = noaaAnswering(loadNoaaFixture());
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl });
  await loadTideEvents({ ...thirtyDays, lastDate: '2027-03-09', nowMs: NOW_MS, storage, fetchImpl });
  await loadTideEvents({ ...thirtyDays, stationId: '9413450', nowMs: NOW_MS, storage, fetchImpl });
  assert.equal(requestedUrls.length, 3);
});

test('when NOAA cannot be reached, an expired copy is shown with the time it was saved', async () => {
  const storage = new MemoryStorage();
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl: noaaAnswering(loadNoaaFixture()).fetchImpl });
  const nextDay = { stationId: '9414131', firstDate: '2026-12-11', lastDate: '2027-01-09' };
  const result = await loadTideEvents({ ...nextDay, nowMs: NOW_MS + 26 * HOUR_MS, storage, fetchImpl: noaaUnreachable });
  assert.equal(result.source, 'stale-cache');
  assert.equal(result.savedAtMs, NOW_MS);
  assert.equal(result.events.length, 28);
});

test('when NOAA cannot be reached and nothing is saved, the failure says so', async () => {
  await assert.rejects(
    loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: new MemoryStorage(), fetchImpl: noaaUnreachable }),
    { message: 'Could not reach NOAA. Check your connection and try again.' },
  );
});

test('a saved copy for a different station is never used as a fallback', async () => {
  const storage = new MemoryStorage();
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl: noaaAnswering(loadNoaaFixture()).fetchImpl });
  await assert.rejects(
    loadTideEvents({ ...thirtyDays, stationId: '9413450', nowMs: NOW_MS, storage, fetchImpl: noaaUnreachable }),
    { message: 'Could not reach NOAA. Check your connection and try again.' },
  );
});

test('a NOAA error body is reported and never saved', async () => {
  const storage = new MemoryStorage();
  const { fetchImpl } = noaaAnswering({ error: { message: 'Wrong Station ID' } });
  await assert.rejects(loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl }), {
    message: 'NOAA could not provide tide predictions: Wrong Station ID',
  });
  assert.equal(storage.length, 0);
});

test('an HTTP failure is reported with its status', async () => {
  const { fetchImpl } = noaaAnswering({}, { ok: false, status: 503 });
  await assert.rejects(loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: new MemoryStorage(), fetchImpl }), {
    message: 'NOAA answered with an error (HTTP 503).',
  });
});

test('a request NOAA has not answered after 15 seconds is abandoned', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const neverAnswers = (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    });
  const pending = loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: new MemoryStorage(), fetchImpl: neverAnswers });
  const outcome = assert.rejects(pending, { message: 'NOAA did not answer within 15 seconds.' });
  context.mock.timers.tick(14999);
  context.mock.timers.tick(1);
  await outcome;
});

test('predictions still load when the browser refuses to store anything', async () => {
  const refusingStorage = new MemoryStorage();
  refusingStorage.setItem = () => {
    throw new DOMException('Quota exceeded', 'QuotaExceededError');
  };
  const { fetchImpl } = noaaAnswering(loadNoaaFixture());
  const withRefusal = await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: refusingStorage, fetchImpl });
  const withNone = await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: null, fetchImpl });
  assert.equal(withRefusal.source, 'network');
  assert.equal(withNone.source, 'network');
});

test('a damaged saved copy is ignored', async () => {
  const storage = new MemoryStorage();
  storage.setItem('mussel-time:tides:9414131:2026-12-09:2027-01-09', '{not json');
  const { fetchImpl } = noaaAnswering(loadNoaaFixture());
  const result = await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl });
  assert.equal(result.source, 'network');
});

test('copies more than a week old are cleared out when a new one is saved', async () => {
  const storage = new MemoryStorage();
  const { fetchImpl } = noaaAnswering(loadNoaaFixture());
  await loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage, fetchImpl });
  const eightDaysOn = { stationId: '9414131', firstDate: '2026-12-18', lastDate: '2027-01-16' };
  await loadTideEvents({ ...eightDaysOn, nowMs: NOW_MS + 8 * 24 * HOUR_MS, storage, fetchImpl });
  assert.equal(storage.length, 1);
});

test('a reply that is not JSON is reported', async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => JSON.parse('<html>Service unavailable</html>'),
  });
  await assert.rejects(loadTideEvents({ ...thirtyDays, nowMs: NOW_MS, storage: new MemoryStorage(), fetchImpl }), {
    message: 'NOAA sent a reply this page cannot read.',
  });
});
