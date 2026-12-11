import { formatFeet, formatHeight } from '../domain/tides.js';
import { addDays, addMonths, formatDate, formatMonth, formatTime, weekdayOf, WEEKDAYS } from '../domain/time.js';
import { colourForHeight, heightColourKey } from './heightScale.js';
import { CLOSED_LABEL, TIER_LABELS } from './windowList.js';

const CLOSED_MARK = 'closed';
const TODAY_MARK = 'today';
const SELECTED_MARK = 'selected';
const LEGEND_SAMPLE_DAY = '8';
const COLOUR_SCALE_TITLE = 'Circled days are open. Colour: height of the low';

// An open day is explained by the colour scale; these are the marks that have no colour.
export const CALENDAR_LEGEND = [
  { mark: CLOSED_MARK, label: CLOSED_LABEL },
  { mark: TODAY_MARK, label: 'Today' },
  { mark: SELECTED_MARK, label: 'Shown in chart' },
];

const firstOfMonth = (isoDate) => `${isoDate.slice(0, 7)}-01`;

function lowestWindowByDate(windows) {
  const lowestByDate = new Map();
  for (const window of windows) {
    const lowestSoFar = lowestByDate.get(window.localDate);
    if (!lowestSoFar || window.heightFt < lowestSoFar.heightFt) lowestByDate.set(window.localDate, window);
  }
  return lowestByDate;
}

// The day button shows only a number, so this sentence is all a screen reader has.
function describeMarkedDay(window, timeZone) {
  const status = window.closure
    ? `${CLOSED_LABEL.toLowerCase()}, ${window.closure.label}`
    : TIER_LABELS[window.tier].toLowerCase();
  return (
    `${formatDate(window.localDate)}: ${status}, ` +
    `low ${formatHeight(window.heightFt)} at ${formatTime(window.lowMs, timeZone)}`
  );
}

function markFor(window, timeZone) {
  return {
    tier: window.closure ? CLOSED_MARK : window.tier,
    height: formatFeet(window.heightFt),
    ringColour: window.closure ? null : colourForHeight(window.heightFt),
    label: describeMarkedDay(window, timeZone),
    window,
  };
}

function buildMonth(monthStart, { firstDate, lastDate, todayDate, timeZone, lowestByDate }) {
  const nextMonthStart = addMonths(monthStart, 1);
  const cells = Array.from({ length: weekdayOf(monthStart) }, () => null);
  for (let isoDate = monthStart; isoDate < nextMonthStart; isoDate = addDays(isoDate, 1)) {
    const inRange = isoDate >= firstDate && isoDate <= lastDate;
    const window = inRange ? lowestByDate.get(isoDate) : undefined;
    cells.push({
      isoDate,
      dayNumber: Number(isoDate.slice(8)),
      inRange,
      isToday: isoDate === todayDate,
      mark: window ? markFor(window, timeZone) : null,
    });
  }
  while (cells.length % WEEKDAYS.length !== 0) cells.push(null);

  const weeks = [];
  for (let weekStart = 0; weekStart < cells.length; weekStart += WEEKDAYS.length) {
    weeks.push(cells.slice(weekStart, weekStart + WEEKDAYS.length));
  }
  return { name: formatMonth(monthStart), weeks };
}

// ISO dates sort as text, so the month loop and the range checks compare plain strings.
export function buildCalendarMonths({ windows, firstDate, lastDate, todayDate, timeZone }) {
  const lowestByDate = lowestWindowByDate(windows);
  const months = [];
  for (let monthStart = firstOfMonth(firstDate); monthStart <= lastDate; monthStart = addMonths(monthStart, 1)) {
    months.push(buildMonth(monthStart, { firstDate, lastDate, todayDate, timeZone, lowestByDate }));
  }
  return months;
}

const endsOf = (months) => ({ firstName: months[0].name, lastName: months.at(-1).name });

// The months on screen for a first month and the number that fit. Paging and a change of
// width both come through here, so neither can draw a month the year ahead does not have.
export function pageOfMonths(months, { firstIndex, monthsPerPage }) {
  const lastFirstIndex = Math.max(0, months.length - monthsPerPage);
  const clampedFirstIndex = Math.min(Math.max(firstIndex, 0), lastFirstIndex);
  const monthsOnScreen = months.slice(clampedFirstIndex, clampedFirstIndex + monthsPerPage);
  const { firstName, lastName } = endsOf(monthsOnScreen);
  return {
    firstIndex: clampedFirstIndex,
    months: monthsOnScreen,
    label: firstName === lastName ? firstName : `${firstName} to ${lastName}`,
    canGoEarlier: clampedFirstIndex > 0,
    canGoLater: clampedFirstIndex < lastFirstIndex,
  };
}

// The grids do not say where the year ahead stops, and a ring around a number does not look
// pressable. The year is spelled out because the last date is twelve months away.
export function describeCalendarRange(lastDate) {
  return `Tap a marked day to see its tide chart. Today through ${formatDate(lastDate)}, ${lastDate.slice(0, 4)}.`;
}

// Without this, a page of plain numbers looks the same as one that failed to load its marks.
export function describeNoOpenDays(monthsOnScreen) {
  const hasOpenDay = monthsOnScreen.some((month) =>
    month.weeks.some((week) => week.some((day) => day?.mark && day.mark.tier !== CLOSED_MARK)),
  );
  if (hasOpenDay) return null;
  const { firstName, lastName } = endsOf(monthsOnScreen);
  return firstName === lastName ? `No open days in ${firstName}.` : `No open days from ${firstName} to ${lastName}.`;
}

function buildDayNumber(text) {
  const dayNumber = document.createElement('span');
  dayNumber.className = 'calendar__day-number';
  dayNumber.textContent = text;
  return dayNumber;
}

function buildDay(day, onSelect) {
  if (!day.mark) {
    const plainDay = document.createElement('span');
    plainDay.className = 'calendar__day';
    plainDay.append(buildDayNumber(String(day.dayNumber)));
    return plainDay;
  }

  const dayButton = document.createElement('button');
  dayButton.type = 'button';
  dayButton.className = 'calendar__day calendar__day-button';
  dayButton.dataset.date = day.isoDate;
  dayButton.dataset.tier = day.mark.tier;
  dayButton.dataset.height = day.mark.height;
  if (day.mark.ringColour) dayButton.style.setProperty('--ring-colour', day.mark.ringColour);
  dayButton.setAttribute('aria-label', day.mark.label);
  dayButton.setAttribute('aria-pressed', 'false');
  dayButton.addEventListener('click', () => onSelect(day.mark.window));
  dayButton.append(buildDayNumber(String(day.dayNumber)));
  return dayButton;
}

function buildCell(day, onSelect) {
  const cell = document.createElement('td');
  cell.className = 'calendar__cell';
  if (!day) return cell;

  const dayElement = buildDay(day, onSelect);
  if (!day.inRange) cell.classList.add('calendar__cell--outside');
  if (day.isToday) {
    cell.classList.add('calendar__cell--today');
    // On the button when there is one, so it is announced where focus lands.
    (day.mark ? dayElement : cell).setAttribute('aria-current', 'date');
  }
  cell.append(dayElement);
  return cell;
}

function buildMonthTable(month, onSelect) {
  const table = document.createElement('table');
  table.className = 'calendar';
  const caption = document.createElement('caption');
  caption.className = 'calendar__caption';
  caption.textContent = month.name;

  const headerRow = document.createElement('tr');
  for (const weekday of WEEKDAYS) {
    const columnHeader = document.createElement('th');
    columnHeader.scope = 'col';
    columnHeader.className = 'calendar__weekday';
    columnHeader.textContent = weekday.short;
    columnHeader.setAttribute('aria-label', weekday.long);
    headerRow.append(columnHeader);
  }
  const head = document.createElement('thead');
  head.append(headerRow);

  const body = document.createElement('tbody');
  for (const week of month.weeks) {
    const weekRow = document.createElement('tr');
    weekRow.append(...week.map((day) => buildCell(day, onSelect)));
    body.append(weekRow);
  }

  table.append(caption, head, body);
  return table;
}

export function renderCalendar(container, { months, onSelect }) {
  // A redraw when a phone is turned must not drop keyboard focus from the day it was on.
  const focusedDate = container.contains(document.activeElement) ? document.activeElement.dataset.date : null;
  container.replaceChildren(...months.map((month) => buildMonthTable(month, onSelect)));
  if (focusedDate) container.querySelector(`[data-date="${focusedDate}"]`)?.focus();
}

function buildElement(tagName, className, textContent = '') {
  const element = document.createElement(tagName);
  element.className = className;
  element.textContent = textContent;
  return element;
}

function buildColourScale() {
  const { gradient, labels } = heightColourKey();
  const bar = buildElement('span', 'calendar-key__bar');
  bar.style.backgroundImage = gradient;
  bar.setAttribute('aria-hidden', 'true');
  const stops = buildElement('span', 'calendar-key__stops');
  stops.append(...labels.map((label) => buildElement('span', 'calendar-key__stop', label)));

  const scale = buildElement('div', 'calendar-key__scale');
  scale.append(buildElement('span', 'calendar-key__title', COLOUR_SCALE_TITLE), bar, stops);
  return scale;
}

// Drawn with the classes the grid itself uses, so the key cannot drift from the marks.
function buildLegendItem(legendItem) {
  const sample = buildElement('span', 'calendar__day calendar__day--sample');
  sample.setAttribute('aria-hidden', 'true');
  if (legendItem.mark === CLOSED_MARK) sample.dataset.tier = CLOSED_MARK;
  else sample.classList.add(`calendar__day--${legendItem.mark}`);
  sample.append(buildDayNumber(LEGEND_SAMPLE_DAY));

  const item = document.createElement('li');
  item.append(sample, legendItem.label);
  return item;
}

export function renderCalendarKey(container) {
  const legend = buildElement('ul', 'calendar-legend');
  legend.setAttribute('aria-label', 'Other marks');
  legend.append(...CALENDAR_LEGEND.map(buildLegendItem));
  container.replaceChildren(buildColourScale(), legend);
}

// Marked in place, like the list, so the day just pressed keeps keyboard focus.
export function markSelectedDay(container, selectedDate) {
  for (const dayButton of container.querySelectorAll('.calendar__day-button')) {
    dayButton.setAttribute('aria-pressed', String(dayButton.dataset.date === selectedDate));
  }
}
