import { parsePredictions } from '../domain/tides.js';
import { addDays } from '../domain/time.js';

const NOAA_ENDPOINT = 'https://api.tidesandcurrents.noaa.gov/api/prod/datagetter';
const NOAA_TIMEOUT_MS = 15000;
const HOUR_MS = 3600000;
const CACHE_FRESH_MS = 24 * HOUR_MS;
// Expired copies are kept for a while as the fallback when NOAA is down, then
// cleared so a new range every day cannot fill the browser's storage quota.
const CACHE_KEEP_MS = 7 * 24 * HOUR_MS;
const CACHE_KEY_PREFIX = 'mussel-time:tides:';

export function buildPredictionsUrl({ stationId, beginDate, endDate }) {
  const query = [
    ['product', 'predictions'],
    ['application', 'mussel_time'],
    ['begin_date', beginDate.replaceAll('-', '')],
    ['end_date', endDate.replaceAll('-', '')],
    ['datum', 'MLLW'],
    ['station', stationId],
    // GMT so every time NOAA sends is an unambiguous instant, whatever zone the viewer is in.
    ['time_zone', 'gmt'],
    ['units', 'english'],
    ['interval', 'hilo'],
    ['format', 'json'],
  ];
  return `${NOAA_ENDPOINT}?${query.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;
}

class NoaaRequestError extends Error {
  name = 'NoaaRequestError';
}

async function fetchPredictionsBody(url, fetchImpl) {
  const abortController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    abortController.abort();
  }, NOAA_TIMEOUT_MS);

  try {
    const response = await fetchImpl(url, { signal: abortController.signal });
    if (!response.ok) throw new NoaaRequestError(`NOAA answered with an error (HTTP ${response.status}).`);
    return await response.json();
  } catch (error) {
    if (timedOut) throw new NoaaRequestError(`NOAA did not answer within ${NOAA_TIMEOUT_MS / 1000} seconds.`);
    if (error instanceof NoaaRequestError) throw error;
    if (error instanceof SyntaxError) throw new NoaaRequestError('NOAA sent a reply this page cannot read.');
    throw new NoaaRequestError('Could not reach NOAA. Check your connection and try again.');
  } finally {
    clearTimeout(timeoutId);
  }
}

const cacheKey = (stationId, beginDate, endDate) => `${CACHE_KEY_PREFIX}${stationId}:${beginDate}:${endDate}`;

// Storage can be missing, full, switched off by the browser, or hold a damaged
// entry; the cache is a convenience, so every one of those reads as "no copy".
function readSavedCopies(storage) {
  const copies = [];
  try {
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (!key.startsWith(CACHE_KEY_PREFIX)) continue;
      try {
        copies.push({ key, ...JSON.parse(storage.getItem(key)) });
      } catch {
        copies.push({ key, savedAtMs: 0 });
      }
    }
  } catch {
    return [];
  }
  return copies;
}

function saveCopy(storage, copy, nowMs) {
  try {
    for (const saved of readSavedCopies(storage)) {
      if (nowMs - saved.savedAtMs > CACHE_KEEP_MS) storage.removeItem(saved.key);
    }
    storage.setItem(cacheKey(copy.stationId, copy.beginDate, copy.endDate), JSON.stringify(copy));
  } catch {
    // Nothing to do: the predictions are already in hand for this visit.
  }
}

function newestOverlappingCopy(copies, { stationId, beginDate, endDate }) {
  return copies
    .filter((copy) => copy.stationId === stationId && copy.beginDate <= endDate && copy.endDate >= beginDate)
    .sort((first, second) => second.savedAtMs - first.savedAtMs)[0];
}

export async function loadTideEvents({ stationId, firstDate, lastDate, nowMs, storage, fetchImpl = fetch }) {
  // NOAA's dates are GMT days; a day either side covers the whole local range
  // in any zone and gives the curve a neighbour beyond each end.
  const request = { stationId, beginDate: addDays(firstDate, -1), endDate: addDays(lastDate, 1) };
  const savedCopies = readSavedCopies(storage);

  const exactCopy = savedCopies.find((copy) => copy.key === cacheKey(stationId, request.beginDate, request.endDate));
  if (exactCopy?.body && nowMs - exactCopy.savedAtMs < CACHE_FRESH_MS) {
    return { events: parsePredictions(exactCopy.body), source: 'cache', savedAtMs: exactCopy.savedAtMs };
  }

  try {
    const body = await fetchPredictionsBody(buildPredictionsUrl(request), fetchImpl);
    const events = parsePredictions(body);
    saveCopy(storage, { ...request, savedAtMs: nowMs, body }, nowMs);
    return { events, source: 'network', savedAtMs: nowMs };
  } catch (fetchError) {
    const fallbackCopy = newestOverlappingCopy(savedCopies, request);
    if (!fallbackCopy?.body) throw fetchError;
    return { events: parsePredictions(fallbackCopy.body), source: 'stale-cache', savedAtMs: fallbackCopy.savedAtMs };
  }
}
