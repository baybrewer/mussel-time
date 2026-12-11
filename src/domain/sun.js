import { calendarDateToUtcMs } from './time.js';

// Sunrise and sunset by the NOAA Solar Calculator method (Meeus-based),
// https://gml.noaa.gov/grad/solcalc/calcdetails.html

// 90 degrees plus atmospheric refraction and the sun's radius: the moment the
// upper edge of the disc appears on a sea-level horizon.
const SUNRISE_ZENITH_DEGREES = 90.833;
const MS_PER_DAY = 86400000;
const MS_PER_MINUTE = 60000;
const UNIX_EPOCH_JULIAN_DAY = 2440587.5;
const J2000_JULIAN_DAY = 2451545;

const toRadians = (degrees) => (degrees * Math.PI) / 180;
const toDegrees = (radians) => (radians * 180) / Math.PI;

function solarPosition(instantMs) {
  const julianDay = instantMs / MS_PER_DAY + UNIX_EPOCH_JULIAN_DAY;
  const centuries = (julianDay - J2000_JULIAN_DAY) / 36525;

  const meanLongitude = (280.46646 + centuries * (36000.76983 + centuries * 0.0003032)) % 360;
  const meanAnomaly = 357.52911 + centuries * (35999.05029 - 0.0001537 * centuries);
  const eccentricity = 0.016708634 - centuries * (0.000042037 + 0.0000001267 * centuries);
  const anomalyRadians = toRadians(meanAnomaly);
  const equationOfCenter =
    Math.sin(anomalyRadians) * (1.914602 - centuries * (0.004817 + 0.000014 * centuries)) +
    Math.sin(2 * anomalyRadians) * (0.019993 - 0.000101 * centuries) +
    Math.sin(3 * anomalyRadians) * 0.000289;

  const ascendingNode = toRadians(125.04 - 1934.136 * centuries);
  const apparentLongitude = meanLongitude + equationOfCenter - 0.00569 - 0.00478 * Math.sin(ascendingNode);
  const meanObliquity =
    23 + (26 + (21.448 - centuries * (46.815 + centuries * (0.00059 - centuries * 0.001813))) / 60) / 60;
  const obliquityRadians = toRadians(meanObliquity + 0.00256 * Math.cos(ascendingNode));

  const declinationRadians = Math.asin(Math.sin(obliquityRadians) * Math.sin(toRadians(apparentLongitude)));

  const halfObliquityTangentSquared = Math.tan(obliquityRadians / 2) ** 2;
  const longitudeRadians = toRadians(meanLongitude);
  const equationOfTimeMinutes =
    4 *
    toDegrees(
      halfObliquityTangentSquared * Math.sin(2 * longitudeRadians) -
        2 * eccentricity * Math.sin(anomalyRadians) +
        4 * eccentricity * halfObliquityTangentSquared * Math.sin(anomalyRadians) * Math.cos(2 * longitudeRadians) -
        0.5 * halfObliquityTangentSquared ** 2 * Math.sin(4 * longitudeRadians) -
        1.25 * eccentricity ** 2 * Math.sin(2 * anomalyRadians),
    );

  return { declinationRadians, equationOfTimeMinutes };
}

function horizonCrossingMs({ lat, lng, dayStartUtcMs, direction, evaluateAtMs }) {
  const { declinationRadians, equationOfTimeMinutes } = solarPosition(evaluateAtMs);
  const latitudeRadians = toRadians(lat);
  const hourAngleCosine =
    Math.cos(toRadians(SUNRISE_ZENITH_DEGREES)) / (Math.cos(latitudeRadians) * Math.cos(declinationRadians)) -
    Math.tan(latitudeRadians) * Math.tan(declinationRadians);
  if (Math.abs(hourAngleCosine) > 1) {
    throw new RangeError('The sun does not cross the horizon at this latitude on this date.');
  }
  const hourAngleDegrees = toDegrees(Math.acos(hourAngleCosine));
  const minutesAfterUtcMidnight = 720 - 4 * (lng + direction * hourAngleDegrees) - equationOfTimeMinutes;
  return dayStartUtcMs + minutesAfterUtcMidnight * MS_PER_MINUTE;
}

// isoDate is the calendar date at the place itself. Times are measured from
// UTC midnight of that same date, which lands solar noon (720 - 4 x longitude
// minutes) on the local date for any longitude.
export function sunTimes({ lat, lng, isoDate }) {
  const dayStartUtcMs = calendarDateToUtcMs(isoDate);
  const solarNoonMs = dayStartUtcMs + (720 - 4 * lng) * MS_PER_MINUTE;

  const crossing = (direction) => {
    // The sun's position drifts during the day, so the first answer (worked out
    // from its noon position) is refined once at the time it gives.
    const firstPassMs = horizonCrossingMs({ lat, lng, dayStartUtcMs, direction, evaluateAtMs: solarNoonMs });
    return horizonCrossingMs({ lat, lng, dayStartUtcMs, direction, evaluateAtMs: firstPassMs });
  };

  return { sunriseMs: crossing(1), sunsetMs: crossing(-1) };
}
