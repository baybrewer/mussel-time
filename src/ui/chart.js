import { sunTimes } from '../domain/sun.js';
import { formatHeight, sampleCurve } from '../domain/tides.js';
import {
  addDays,
  formatClockTime,
  formatDate,
  formatHour,
  formatTime,
  localDateOf,
  startOfLocalDay,
} from '../domain/time.js';

const MINUTE_MS = 60000;
const HOUR_MS = 60 * MINUTE_MS;
const CURVE_STEP_MS = 10 * MINUTE_MS;
const TIDE_NAMES = { H: 'High', L: 'Low' };

export function buildDayView({ events, isoDate, location }) {
  const dayStartMs = startOfLocalDay(isoDate, location.timeZone);
  const dayEndMs = startOfLocalDay(addDays(isoDate, 1), location.timeZone);
  return {
    isoDate,
    dayStartMs,
    dayEndMs,
    ...sunTimes({ lat: location.lat, lng: location.lng, isoDate }),
    curvePoints: sampleCurve(events, dayStartMs, dayEndMs, CURVE_STEP_MS),
    dayEvents: events.filter((event) => localDateOf(event.instantMs, location.timeZone) === isoDate),
  };
}

export function dayTableRows(dayView, timeZone) {
  return dayView.dayEvents.map((event) => ({
    tide: TIDE_NAMES[event.type],
    time: formatTime(event.instantMs, timeZone),
    height: formatHeight(event.heightFt),
  }));
}

export function describeChart({ dayView, window, location }) {
  const timeAt = (instantMs) => formatTime(instantMs, location.timeZone);
  const opening = `On ${formatDate(dayView.isoDate)} at ${location.name}`;
  if (!window) return `${opening} there is no upcoming gathering window.`;

  const low = `the tide falls to ${formatHeight(window.heightFt)} at ${timeAt(window.lowMs)}`;
  if (window.closure) return `${opening} ${low}, but mussel harvesting is closed: ${window.closure.label}.`;
  return (
    `${opening} ${low}; the gathering window runs ${timeAt(window.startMs)} to ${timeAt(window.endMs)}, ` +
    `between sunrise at ${timeAt(dayView.sunriseMs)} and sunset at ${timeAt(dayView.sunsetMs)}.`
  );
}

// The plot is one day at one place, so its labels leave the zone name to the caption and the table.
export function lowLabelText(window, timeZone) {
  return `Low: ${formatHeight(window.heightFt)} @ ${formatClockTime(window.lowMs, timeZone)}`;
}

export function sunLabelTexts(dayView, timeZone) {
  return {
    sunrise: `Sunrise ${formatClockTime(dayView.sunriseMs, timeZone)}`,
    sunset: `Sunset ${formatClockTime(dayView.sunsetMs, timeZone)}`,
  };
}

// Label widths are measured in the browser, since the font differs from one phone to the next.
export function fitLabel({ preferredLeft, width, minX, maxX }) {
  return Math.max(minX, Math.min(preferredLeft, maxX - width));
}

// Sunrise reads leftwards from its line and sunset rightwards, so on a short
// winter day on a phone the two never meet in the middle.
export function placeSunLabels({ sunriseX, sunsetX, sunriseWidth, sunsetWidth, minX, maxX, gap }) {
  const wantedSunriseLeft = fitLabel({ preferredLeft: sunriseX - gap - sunriseWidth, width: sunriseWidth, minX, maxX });
  const wantedSunsetLeft = fitLabel({ preferredLeft: sunsetX + gap, width: sunsetWidth, minX, maxX });
  // Whichever label an edge has pushed inwards, the other gives way.
  const sunriseLeft = Math.max(minX, Math.min(wantedSunriseLeft, wantedSunsetLeft - gap - sunriseWidth));
  const sunsetLeft = Math.min(maxX - sunsetWidth, Math.max(wantedSunsetLeft, sunriseLeft + sunriseWidth + gap));
  return { sunriseLeft, sunsetLeft };
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const CHART_HEIGHT_PX = 300;
const MIN_CHART_WIDTH_PX = 280;
const PLOT_MARGIN_PX = { top: 36, right: 10, bottom: 32, left: 70 };
// The height axis always spans at least this much, so one day's curve can be
// compared with another's by eye instead of each day stretching to fit.
const MIN_HEIGHT_AXIS_FT = { low: -2.5, high: 7 };
// Room kept under the day's lowest water for the low-tide label.
const ROOM_BELOW_CURVE_FT = 1.5;
const ROOM_ABOVE_CURVE_FT = 0.5;
const HEIGHT_TICK_STEP_FT = 2;
const HOUR_TICK_STEP = 6;
const EDGE_LABEL_ZONE = 0.15;
const SUN_LABEL_BASELINE_ABOVE_PLOT_PX = 12;
const SUN_LABEL_GAP_PX = 6;
// The halo round the label text is drawn outside the measured width.
const LABEL_EDGE_ROOM_PX = 3;
const LOW_LABEL_BASELINE_BELOW_LOW_PX = 29;
const LOW_LABEL_ROOM_ABOVE_AXIS_PX = 7;

function svgElement(name, attributes = {}, textContent = null) {
  const element = document.createElementNS(SVG_NAMESPACE, name);
  for (const [attribute, value] of Object.entries(attributes)) element.setAttribute(attribute, String(value));
  if (textContent !== null) element.textContent = textContent;
  return element;
}

function anchorNearEdges(fractionAcross) {
  if (fractionAcross < EDGE_LABEL_ZONE) return 'start';
  if (fractionAcross > 1 - EDGE_LABEL_ZONE) return 'end';
  return 'middle';
}

// Drawn at the host's real pixel width (not scaled from a fixed viewBox) so
// axis text stays a readable size on a phone.
export function renderChart(host, { dayView, window, timeZone, thresholdFt, widthPx, animate }) {
  const width = Math.max(MIN_CHART_WIDTH_PX, Math.floor(widthPx));
  const plot = {
    left: PLOT_MARGIN_PX.left,
    right: width - PLOT_MARGIN_PX.right,
    top: PLOT_MARGIN_PX.top,
    bottom: CHART_HEIGHT_PX - PLOT_MARGIN_PX.bottom,
  };
  const heights = dayView.curvePoints.map((point) => point.heightFt);
  const lowestFt = Math.min(MIN_HEIGHT_AXIS_FT.low, Math.min(...heights) - ROOM_BELOW_CURVE_FT);
  const highestFt = Math.max(MIN_HEIGHT_AXIS_FT.high, Math.max(...heights) + ROOM_ABOVE_CURVE_FT);

  const fractionOfDay = (instantMs) => (instantMs - dayView.dayStartMs) / (dayView.dayEndMs - dayView.dayStartMs);
  const xAt = (instantMs) => plot.left + fractionOfDay(instantMs) * (plot.right - plot.left);
  const yAt = (heightFt) => plot.top + ((highestFt - heightFt) / (highestFt - lowestFt)) * (plot.bottom - plot.top);
  const band = (startMs, endMs, className) =>
    svgElement('rect', {
      class: className,
      x: xAt(startMs).toFixed(1),
      y: plot.top,
      width: Math.max(0, xAt(endMs) - xAt(startMs)).toFixed(1),
      height: plot.bottom - plot.top,
    });

  const svg = svgElement('svg', {
    class: animate ? 'chart chart--animate' : 'chart',
    viewBox: `0 0 ${width} ${CHART_HEIGHT_PX}`,
    width,
    height: CHART_HEIGHT_PX,
    role: 'img',
    'aria-labelledby': 'chart-caption',
  });

  svg.append(
    band(dayView.dayStartMs, dayView.dayEndMs, 'chart__day'),
    band(dayView.dayStartMs, dayView.sunriseMs, 'chart__night'),
    band(dayView.sunsetMs, dayView.dayEndMs, 'chart__night'),
  );
  // A closed day has a low worth showing but no time anyone may gather in.
  if (window && !window.closure) svg.append(band(window.startMs, window.endMs, 'chart__window'));

  for (
    let tickFt = Math.ceil(lowestFt / HEIGHT_TICK_STEP_FT) * HEIGHT_TICK_STEP_FT;
    tickFt <= highestFt;
    tickFt += HEIGHT_TICK_STEP_FT
  ) {
    svg.append(
      svgElement('line', { class: 'chart__grid', x1: plot.left, x2: plot.right, y1: yAt(tickFt), y2: yAt(tickFt) }),
      svgElement(
        'text',
        { class: 'chart__axis-label', x: plot.left - 8, y: yAt(tickFt), 'text-anchor': 'end', 'dominant-baseline': 'middle' },
        formatHeight(tickFt),
      ),
    );
  }

  for (let instantMs = dayView.dayStartMs; instantMs <= dayView.dayEndMs; instantMs += HOUR_MS) {
    // Marks are chosen by the wall-clock hour, not by hours since midnight, so
    // on a clock-change day they still land on 6 AM, 12 PM and 6 PM local time.
    const label = formatHour(instantMs, timeZone);
    if (Number.parseInt(label, 10) % HOUR_TICK_STEP !== 0) continue;
    svg.append(
      svgElement('line', { class: 'chart__tick', x1: xAt(instantMs), x2: xAt(instantMs), y1: plot.bottom, y2: plot.bottom + 5 }),
      svgElement(
        'text',
        { class: 'chart__axis-label', x: xAt(instantMs), y: plot.bottom + 22, 'text-anchor': anchorNearEdges(fractionOfDay(instantMs)) },
        label,
      ),
    );
  }

  // Each sun line runs from just under its label down to the time axis.
  const sunLine = (instantMs, className) =>
    svgElement('line', {
      class: className,
      x1: xAt(instantMs).toFixed(1),
      x2: xAt(instantMs).toFixed(1),
      y1: plot.top - SUN_LABEL_BASELINE_ABOVE_PLOT_PX + 5,
      y2: plot.bottom,
    });
  svg.append(
    sunLine(dayView.sunriseMs, 'chart__sun-line'),
    sunLine(dayView.sunsetMs, 'chart__sun-line chart__sun-line--sunset'),
  );

  const curvePath = dayView.curvePoints
    .map((point, index) => `${index === 0 ? 'M' : 'L'}${xAt(point.instantMs).toFixed(1)} ${yAt(point.heightFt).toFixed(1)}`)
    .join(' ');
  const firstPoint = dayView.curvePoints[0];
  const lastPoint = dayView.curvePoints.at(-1);
  if (firstPoint) {
    const waterPath =
      `${curvePath} L${xAt(lastPoint.instantMs).toFixed(1)} ${plot.bottom} ` +
      `L${xAt(firstPoint.instantMs).toFixed(1)} ${plot.bottom} Z`;
    svg.append(svgElement('path', { class: 'chart__water', d: waterPath }));
  }

  svg.append(
    svgElement('line', {
      class: 'chart__threshold',
      x1: plot.left,
      x2: plot.right,
      y1: yAt(thresholdFt),
      y2: yAt(thresholdFt),
    }),
  );

  // pathLength lets the stylesheet draw the curve in with a dash offset of 1,
  // whatever the curve's real length is at this width.
  if (firstPoint) svg.append(svgElement('path', { class: 'chart__curve', d: curvePath, pathLength: 1 }));

  const sunTexts = sunLabelTexts(dayView, timeZone);
  const sunLabelY = plot.top - SUN_LABEL_BASELINE_ABOVE_PLOT_PX;
  const sunriseLabel = svgElement('text', { class: 'chart__sun-label', y: sunLabelY }, sunTexts.sunrise);
  const sunsetLabel = svgElement('text', { class: 'chart__sun-label chart__sun-label--sunset', y: sunLabelY }, sunTexts.sunset);
  svg.append(sunriseLabel, sunsetLabel);

  let lowLabel = null;
  if (window) {
    const lowY = yAt(window.heightFt);
    lowLabel = svgElement(
      'text',
      {
        class: 'chart__low-label',
        y: Math.min(lowY + LOW_LABEL_BASELINE_BELOW_LOW_PX, plot.bottom - LOW_LABEL_ROOM_ABOVE_AXIS_PX).toFixed(1),
      },
      lowLabelText(window, timeZone),
    );
    svg.append(
      svgElement('circle', { class: 'chart__low-marker', cx: xAt(window.lowMs).toFixed(1), cy: lowY.toFixed(1), r: 6 }),
      lowLabel,
    );
  }

  host.replaceChildren(svg);

  // Text can only be measured once it is on the page, so the labels that must
  // not be clipped or collide are placed after the drawing is attached.
  const drawing = { minX: LABEL_EDGE_ROOM_PX, maxX: width - LABEL_EDGE_ROOM_PX };
  const sunLabelLefts = placeSunLabels({
    sunriseX: xAt(dayView.sunriseMs),
    sunsetX: xAt(dayView.sunsetMs),
    sunriseWidth: sunriseLabel.getComputedTextLength(),
    sunsetWidth: sunsetLabel.getComputedTextLength(),
    gap: SUN_LABEL_GAP_PX,
    ...drawing,
  });
  sunriseLabel.setAttribute('x', sunLabelLefts.sunriseLeft.toFixed(1));
  sunsetLabel.setAttribute('x', sunLabelLefts.sunsetLeft.toFixed(1));
  if (lowLabel) {
    const lowLabelWidth = lowLabel.getComputedTextLength();
    const lowLabelLeft = fitLabel({
      preferredLeft: xAt(window.lowMs) - lowLabelWidth / 2,
      width: lowLabelWidth,
      ...drawing,
      // An early-morning low would otherwise push its label over the height axis.
      minX: plot.left,
    });
    lowLabel.setAttribute('x', lowLabelLeft.toFixed(1));
  }
}

export function renderDayTable(tableBody, rows) {
  const tableRows = rows.map((row) => {
    const tableRow = document.createElement('tr');
    const tideCell = document.createElement('th');
    tideCell.scope = 'row';
    tideCell.textContent = row.tide;
    const timeCell = document.createElement('td');
    timeCell.className = 'numeric';
    timeCell.textContent = row.time;
    const heightCell = document.createElement('td');
    heightCell.className = 'numeric';
    heightCell.textContent = row.height;
    tableRow.append(tideCell, timeCell, heightCell);
    return tableRow;
  });
  tableBody.replaceChildren(...tableRows);
}
