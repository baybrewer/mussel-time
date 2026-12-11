const formatterCache = new Map();

function formatterFor(timeZone, options) {
  const cacheKey = timeZone + JSON.stringify(options);
  if (!formatterCache.has(cacheKey)) {
    formatterCache.set(cacheKey, new Intl.DateTimeFormat('en-US', { ...options, timeZone }));
  }
  return formatterCache.get(cacheKey);
}

function partsOf(instantMs, timeZone, options) {
  const parts = {};
  for (const { type, value } of formatterFor(timeZone, options).formatToParts(instantMs)) {
    parts[type] = value;
  }
  return parts;
}

const CLOCK_FIELDS = { hour: 'numeric', minute: '2-digit', hour12: true };

// Joined from parts because browsers disagree on the space before AM/PM
// (some use U+202F), and the page text must read the same everywhere.
const clockText = (parts) => `${parts.hour}:${parts.minute} ${parts.dayPeriod}`;

// For a label that sits on the plot of one day at one place, where the zone is already known.
export function formatClockTime(instantMs, timeZone) {
  return clockText(partsOf(instantMs, timeZone, CLOCK_FIELDS));
}

export function formatTime(instantMs, timeZone) {
  const parts = partsOf(instantMs, timeZone, { ...CLOCK_FIELDS, timeZoneName: 'short' });
  return `${clockText(parts)} ${parts.timeZoneName}`;
}

export function formatHour(instantMs, timeZone) {
  const parts = partsOf(instantMs, timeZone, { hour: 'numeric', hour12: true });
  return `${parts.hour} ${parts.dayPeriod}`;
}

const WALL_CLOCK_FIELDS = {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
};

export function localDateOf(instantMs, timeZone) {
  const parts = partsOf(instantMs, timeZone, WALL_CLOCK_FIELDS);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// A calendar date carries no zone, so it is held as UTC midnight purely to do
// calendar arithmetic and naming; it never stands for an instant at the location.
export function calendarDateToUtcMs(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

export function addDays(isoDate, dayCount) {
  const shifted = new Date(calendarDateToUtcMs(isoDate));
  shifted.setUTCDate(shifted.getUTCDate() + dayCount);
  return shifted.toISOString().slice(0, 10);
}

// A day the later month does not have (the 31st, February 30th) becomes that
// month's last day instead of spilling into the month after.
export function addMonths(isoDate, monthCount) {
  const [year, month, day] = isoDate.split('-').map(Number);
  const targetMonthIndex = month - 1 + monthCount;
  const lastDayOfTargetMonth = new Date(Date.UTC(year, targetMonthIndex + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, targetMonthIndex, Math.min(day, lastDayOfTargetMonth))).toISOString().slice(0, 10);
}

export function weekdayOf(isoDate) {
  return new Date(calendarDateToUtcMs(isoDate)).getUTCDay();
}

const A_SUNDAY = '2023-01-01';

// Named by the same formatter as every date on the page, Sunday first.
export const WEEKDAYS = Array.from({ length: 7 }, (unused, dayOffset) => {
  const dayMs = calendarDateToUtcMs(addDays(A_SUNDAY, dayOffset));
  return {
    short: partsOf(dayMs, 'UTC', { weekday: 'short' }).weekday,
    long: partsOf(dayMs, 'UTC', { weekday: 'long' }).weekday,
  };
});

export function formatDate(isoDate) {
  const parts = partsOf(calendarDateToUtcMs(isoDate), 'UTC', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return `${parts.weekday}, ${parts.month} ${parts.day}`;
}

export function formatMonth(isoDate) {
  const parts = partsOf(calendarDateToUtcMs(isoDate), 'UTC', { month: 'long', year: 'numeric' });
  return `${parts.month} ${parts.year}`;
}

function zoneOffsetMs(instantMs, timeZone) {
  const parts = partsOf(instantMs, timeZone, WALL_CLOCK_FIELDS);
  const wallClockAsUtcMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return wallClockAsUtcMs - instantMs;
}

export function startOfLocalDay(isoDate, timeZone) {
  const midnightAsUtcMs = calendarDateToUtcMs(isoDate);
  // The offset at the first guess can sit on the wrong side of a clock change,
  // so it is looked up again at the corrected instant.
  const firstGuessMs = midnightAsUtcMs - zoneOffsetMs(midnightAsUtcMs, timeZone);
  return midnightAsUtcMs - zoneOffsetMs(firstGuessMs, timeZone);
}
