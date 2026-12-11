const NOAA_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;
const NOAA_HEIGHT_PATTERN = /^-?\d+(\.\d+)?$/;
const TIDE_TYPES = ['H', 'L'];

export class TideDataError extends Error {
  name = 'TideDataError';
}

// NOAA's `t` is GMT because the request asks for time_zone=gmt, so it is read
// field by field into a UTC instant and never through the viewer's own zone.
function parseUtcInstant(noaaTime) {
  const match = NOAA_TIME_PATTERN.exec(noaaTime);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const instant = new Date(Date.UTC(year, month - 1, day, hour, minute));
  const fieldsSurvived =
    instant.getUTCMonth() === month - 1 && instant.getUTCDate() === day && instant.getUTCHours() === hour && minute < 60;
  return fieldsSurvived ? instant.getTime() : null;
}

function parsePrediction(prediction) {
  const { t, v, type } = prediction ?? {};
  const instantMs = parseUtcInstant(String(t));
  if (instantMs === null || !NOAA_HEIGHT_PATTERN.test(String(v)) || !TIDE_TYPES.includes(type)) {
    // One unreadable event would bend the curve between its neighbours and could
    // hide a low tide, so the whole response is refused instead of skipping it.
    throw new TideDataError(
      `NOAA sent a tide prediction this page cannot read (time "${t}", height "${v}", type "${type}").`,
    );
  }
  return { instantMs, heightFt: Number(v), type };
}

export function parsePredictions(responseBody) {
  if (responseBody?.error) {
    throw new TideDataError(`NOAA could not provide tide predictions: ${responseBody.error.message}`);
  }
  if (!Array.isArray(responseBody?.predictions) || responseBody.predictions.length === 0) {
    throw new TideDataError('NOAA returned no tide predictions for these dates.');
  }
  return responseBody.predictions.map(parsePrediction).sort((first, second) => first.instantMs - second.instantMs);
}

// Water level between a high and a low is close to half a cosine wave: slack
// at each turn of the tide and fastest midway between them.
export function heightAt(events, instantMs) {
  for (let index = 0; index < events.length - 1; index += 1) {
    const earlier = events[index];
    const later = events[index + 1];
    if (instantMs >= earlier.instantMs && instantMs <= later.instantMs) {
      const fractionElapsed = (instantMs - earlier.instantMs) / (later.instantMs - earlier.instantMs);
      const weightOfLater = (1 - Math.cos(Math.PI * fractionElapsed)) / 2;
      // Blended rather than "earlier + difference x weight" so the result is
      // exactly each event's own height at its instant, with no rounding drift.
      return earlier.heightFt * (1 - weightOfLater) + later.heightFt * weightOfLater;
    }
  }
  return null;
}

// Samples at a steady step, plus every high and low inside the span, so the
// drawn curve turns exactly where the tide does rather than between samples.
export function sampleCurve(events, startMs, endMs, stepMs) {
  const instants = new Set();
  for (let instantMs = startMs; instantMs <= endMs; instantMs += stepMs) instants.add(instantMs);
  for (const event of events) {
    if (event.instantMs >= startMs && event.instantMs <= endMs) instants.add(event.instantMs);
  }
  return [...instants]
    .sort((first, second) => first - second)
    .map((instantMs) => ({ instantMs, heightFt: heightAt(events, instantMs) }))
    .filter((point) => point.heightFt !== null);
}

export function formatFeet(heightFt) {
  const tenths = Math.round(heightFt * 10);
  // A plain hyphen sits tight against the digits; the typographic minus left a gap that read as a dash.
  const sign = tenths < 0 ? '-' : '';
  return `${sign}${(Math.abs(tenths) / 10).toFixed(1)}`;
}

export function formatHeight(heightFt) {
  return `${formatFeet(heightFt)} ft`;
}
