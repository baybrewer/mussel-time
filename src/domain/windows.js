import { sunTimes } from './sun.js';
import { localDateOf } from './time.js';

const MS_PER_MINUTE = 60000;

export function tierForLow(heightFt, thresholds) {
  if (heightFt <= thresholds.bestMaxFt) return 'best';
  if (heightFt <= thresholds.goodMaxFt) return 'good';
  return null;
}

// ISO dates and zero-padded month-days sort as text, so the inclusive bounds
// compare as plain strings.
export function closureOn(isoDate, rules) {
  const monthDay = isoDate.slice(5);
  const recurring = rules.recurringClosures.find(
    (closure) => monthDay >= closure.startMonthDay && monthDay <= closure.endMonthDay,
  );
  const advisory = rules.advisories.find((closure) => isoDate >= closure.start && isoDate <= closure.end);
  const closure = advisory ?? recurring;
  return closure ? { label: closure.label, url: closure.url } : null;
}

export function findWindows({ events, location, rules, firstDate, lastDate, nowMs }) {
  const windows = [];
  let afterDarkCount = 0;

  for (const event of events) {
    const tier = event.type === 'L' ? tierForLow(event.heightFt, rules.thresholds) : null;
    if (!tier) continue;

    const localDate = localDateOf(event.instantMs, location.timeZone);
    if (localDate < firstDate || localDate > lastDate) continue;
    const { sunriseMs, sunsetMs } = sunTimes({ lat: location.lat, lng: location.lng, isoDate: localDate });
    if (event.instantMs < sunriseMs || event.instantMs > sunsetMs) {
      if (event.instantMs >= nowMs) afterDarkCount += 1;
      continue;
    }

    const { minutesBeforeLow, minutesAfterLow } = rules.windowOffsets;
    const endMs = Math.min(sunsetMs, event.instantMs + minutesAfterLow * MS_PER_MINUTE);
    if (endMs < nowMs) continue;

    windows.push({
      localDate,
      tier,
      heightFt: event.heightFt,
      lowMs: event.instantMs,
      startMs: Math.max(sunriseMs, event.instantMs - minutesBeforeLow * MS_PER_MINUTE),
      endMs,
      sunriseMs,
      sunsetMs,
      closure: closureOn(localDate, rules),
    });
  }

  return { windows, afterDarkCount };
}
