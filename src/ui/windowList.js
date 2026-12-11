import { formatHeight } from '../domain/tides.js';
import { formatDate, formatMonth, formatTime } from '../domain/time.js';

export const TIER_LABELS = { best: 'Best', good: 'Good' };
export const CLOSED_LABEL = 'Closed';
const CLOSED_PREFIX = `${CLOSED_LABEL}: `;

export function describeSummary({ windows, days, timeZone, thresholds }) {
  const openWindows = windows.filter((window) => !window.closure);
  if (openWindows.length > 0) {
    const [next] = openWindows;
    const trips = openWindows.length === 1 ? '1 open trip' : `${openWindows.length} open trips`;
    return (
      `${trips} in the next ${days} days. ` +
      `Next: ${formatDate(next.localDate)}, low ${formatHeight(next.heightFt)} at ${formatTime(next.lowMs, timeZone)}.`
    );
  }
  if (windows.length > 0) {
    return `No open trips in the next ${days} days. Every daylight minus tide in that time falls in a closure.`;
  }
  return `No daylight tide drops to ${formatHeight(thresholds.goodMaxFt)} or lower in the next ${days} days.`;
}

export function describeTiers({ thresholds, windowOffsets }) {
  return (
    `${TIER_LABELS.good} means a low of ${formatHeight(thresholds.goodMaxFt)} or lower; ` +
    `${TIER_LABELS.best} means ${formatHeight(thresholds.bestMaxFt)} or lower. ` +
    `Each window runs from ${windowOffsets.minutesBeforeLow} minutes before the low ` +
    `to ${windowOffsets.minutesAfterLow} minutes after it, kept inside daylight.`
  );
}

export function describeAfterDark(afterDarkCount) {
  if (afterDarkCount === 0) return '';
  return afterDarkCount === 1
    ? '1 more minus tide falls after dark'
    : `${afterDarkCount} more minus tides fall after dark`;
}

export function windowCardText(window, timeZone) {
  const timeAt = (instantMs) => formatTime(instantMs, timeZone);
  return {
    date: formatDate(window.localDate),
    tier: TIER_LABELS[window.tier],
    low: `Low: ${formatHeight(window.heightFt)} at ${timeAt(window.lowMs)}`,
    span: `Window ${timeAt(window.startMs)} to ${timeAt(window.endMs)}`,
    sun: `Sunrise ${timeAt(window.sunriseMs)}, sunset ${timeAt(window.sunsetMs)}`,
  };
}

export function groupByMonth(windows) {
  const groups = [];
  for (const window of windows) {
    const month = formatMonth(window.localDate);
    if (groups.at(-1)?.month !== month) groups.push({ month, windows: [] });
    groups.at(-1).windows.push(window);
  }
  return groups;
}

function buildCard({ window, timeZone, template, onSelect }) {
  const card = template.content.firstElementChild.cloneNode(true);
  const text = windowCardText(window, timeZone);
  const selectButton = card.querySelector('.window-card__select');

  card.querySelector('.window-card__date').textContent = text.date;
  card.querySelector('.window-card__low').textContent = text.low;
  card.querySelector('.window-card__span').textContent = text.span;
  card.querySelector('.window-card__sun').textContent = text.sun;

  const tierBadge = card.querySelector('.tier-badge');
  tierBadge.textContent = text.tier;
  tierBadge.classList.add(`tier-badge--${window.tier}`);

  if (window.closure) {
    card.classList.add('window-card--closed');
    const closureLine = card.querySelector('.window-card__closure');
    const closureLink = document.createElement('a');
    closureLink.href = window.closure.url;
    closureLink.textContent = window.closure.label;
    closureLine.append(CLOSED_PREFIX, closureLink);
    closureLine.hidden = false;
  }

  selectButton.dataset.lowMs = String(window.lowMs);
  selectButton.addEventListener('click', () => onSelect(window));
  return card;
}

export function renderWindowList(container, { windows, timeZone, template, onSelect }) {
  const monthSections = groupByMonth(windows).map((group) => {
    const section = document.createElement('section');
    section.className = 'month-group';
    const heading = document.createElement('h3');
    heading.className = 'month-group__name';
    heading.textContent = group.month;
    const list = document.createElement('ul');
    list.className = 'window-list';
    list.append(...group.windows.map((window) => buildCard({ window, timeZone, template, onSelect })));
    section.append(heading, list);
    return section;
  });
  container.replaceChildren(...monthSections);
}

// Selection is marked in place, without rebuilding the list, so the button the
// person just pressed keeps keyboard focus.
export function markSelectedWindow(container, selectedLowMs) {
  for (const selectButton of container.querySelectorAll('.window-card__select')) {
    selectButton.setAttribute('aria-pressed', String(selectButton.dataset.lowMs === String(selectedLowMs)));
  }
}
