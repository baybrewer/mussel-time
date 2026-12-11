import { LOCATIONS, resolveLocation } from '../config/locations.js';
import { rulesFor } from '../config/regulations.js';
import { loadTideEvents } from '../data/noaa.js';
import { formatHeight } from '../domain/tides.js';
import { addDays, addMonths, formatDate, localDateOf } from '../domain/time.js';
import { findWindows } from '../domain/windows.js';
import {
  buildCalendarMonths,
  describeCalendarRange,
  describeNoOpenDays,
  markSelectedDay,
  renderCalendar,
  renderCalendarLegend,
} from './calendar.js';
import { buildDayView, dayTableRows, describeChart, renderChart, renderDayTable } from './chart.js';
import {
  describeAfterDark,
  describeSummary,
  describeTiers,
  markSelectedWindow,
  renderWindowList,
} from './windowList.js';

export const RANGE_DAY_OPTIONS = [30, 90, 180, 360];
const DEFAULT_RANGE_DAYS = 30;
const VIEW_OPTIONS = ['list', 'calendar'];
const CALENDAR_MONTHS = 3;
const HOUR_MS = 3600000;

export function readPageSettings(search) {
  const query = new URLSearchParams(search);
  const { location, unknownId } = resolveLocation(query.get('loc'));
  const requestedDays = RANGE_DAY_OPTIONS.find((option) => String(option) === query.get('days'));
  const requestedView = VIEW_OPTIONS.find((option) => option === query.get('view'));
  return {
    location,
    unknownLocationId: unknownId,
    days: requestedDays ?? DEFAULT_RANGE_DAYS,
    view: requestedView ?? VIEW_OPTIONS[0],
  };
}

export function describeUnknownLocation(unknownLocationId, fallbackName) {
  return `There is no location called "${unknownLocationId}". Showing ${fallbackName} instead.`;
}

export function dateRangeFrom(nowMs, days, timeZone) {
  const firstDate = localDateOf(nowMs, timeZone);
  return { firstDate, lastDate: addDays(firstDate, days - 1) };
}

// One request serves both views, so it has to reach as far as the longer of them.
export function rangesFrom(nowMs, days, timeZone) {
  const list = dateRangeFrom(nowMs, days, timeZone);
  const calendar = { firstDate: list.firstDate, lastDate: addMonths(list.firstDate, CALENDAR_MONTHS) };
  const lastDate = list.lastDate > calendar.lastDate ? list.lastDate : calendar.lastDate;
  return { list, calendar, load: { firstDate: list.firstDate, lastDate } };
}

function describeAge(ageMs) {
  const hours = Math.floor(ageMs / HOUR_MS);
  if (hours < 1) return 'less than an hour ago';
  if (hours === 1) return '1 hour ago';
  if (hours < 48) return `${hours} hours ago`;
  return `${Math.floor(hours / 24)} days ago`;
}

export function describeSavedCopy(savedAtMs, nowMs) {
  return `NOAA could not be reached, so these are tide predictions saved ${describeAge(nowMs - savedAtMs)}. Some dates may be missing.`;
}

function browserStorage() {
  // Reading the property itself throws in some private-browsing modes.
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function startApp() {
  const page = Object.fromEntries(
    [
      'location-select',
      'range-choices',
      'location-notice',
      'summary',
      'after-dark',
      'saved-copy-note',
      'load-error',
      'load-error-message',
      'retry-button',
      'rules-text',
      'rules-links',
      'layout',
      'chart-section',
      'windows-section',
      'chart-heading',
      'chart-host',
      'chart-caption',
      'legend-threshold',
      'day-table-body',
      'tiers-note',
      'view-list',
      'view-calendar',
      'list-view',
      'window-groups',
      'empty-state',
      'window-card-template',
      'calendar-view',
      'calendar-legend',
      'calendar-note',
      'calendar-empty',
      'calendar-months',
    ].map((id) => [id, document.getElementById(id)]),
  );
  const storage = browserStorage();

  let settings = readPageSettings(window.location.search);
  let latestLoadId = 0;
  let shown = null;
  let drawnChartWidthPx = 0;

  const rules = () => rulesFor(settings.location.rulesId);

  function setResultsHidden(isHidden) {
    page['chart-section'].hidden = isHidden;
    page['windows-section'].hidden = isHidden;
  }

  function setQueryParameter(name, value) {
    const query = new URLSearchParams(window.location.search);
    query.set(name, value);
    window.history.replaceState(null, '', `?${query}`);
    settings = readPageSettings(window.location.search);
    renderSettings();
  }

  function setQueryParameterAndReload(name, value) {
    setQueryParameter(name, value);
    load();
  }

  function buildControls() {
    for (const location of LOCATIONS) {
      const option = document.createElement('option');
      option.value = location.id;
      option.textContent = `${location.name}, ${location.region}`;
      page['location-select'].append(option);
    }
    page['location-select'].addEventListener('change', (event) => setQueryParameterAndReload('loc', event.target.value));

    for (const days of RANGE_DAY_OPTIONS) {
      const label = document.createElement('label');
      label.className = 'range-choice';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'days';
      radio.value = String(days);
      radio.addEventListener('change', () => setQueryParameterAndReload('days', radio.value));
      const text = document.createElement('span');
      text.textContent = `${days} days`;
      label.append(radio, text);
      page['range-choices'].append(label);
    }

    // Both views are drawn from tides already loaded. Reloading here would hide
    // the section that holds the switch and drop keyboard focus from it.
    for (const view of VIEW_OPTIONS) {
      page[`view-${view}`].addEventListener('click', () => setQueryParameter('view', view));
    }
    renderCalendarLegend(page['calendar-legend']);

    page['retry-button'].addEventListener('click', () => {
      load();
      // Retry hides itself; without this the keyboard focus would fall back to
      // the top of the page.
      page.summary.focus();
    });
  }

  function renderSettings() {
    page['location-select'].value = settings.location.id;
    for (const radio of page['range-choices'].querySelectorAll('input')) {
      radio.checked = radio.value === String(settings.days);
    }

    page['location-notice'].hidden = settings.unknownLocationId === null;
    // textContent, never markup: the value comes straight from the address bar.
    page['location-notice'].textContent =
      settings.unknownLocationId === null
        ? ''
        : describeUnknownLocation(settings.unknownLocationId, settings.location.name);

    page['rules-text'].textContent = rules().noticeText;
    page['rules-links'].replaceChildren(
      ...rules().sourceLinks.map((source) => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = source.url;
        link.textContent = source.label;
        item.append(link);
        return item;
      }),
    );
    page['legend-threshold'].textContent = `${formatHeight(rules().thresholds.goodMaxFt)} line`;
    page['tiers-note'].textContent = describeTiers(rules());

    for (const view of VIEW_OPTIONS) {
      page[`view-${view}`].setAttribute('aria-pressed', String(view === settings.view));
      page[`${view}-view`].hidden = view !== settings.view;
    }
    // The stylesheet gives the calendar a wider column than the list.
    page.layout.dataset.view = settings.view;
  }

  function drawSelectedDay({ animate }) {
    const { dayView, selectedWindow } = shown;
    drawnChartWidthPx = page['chart-host'].clientWidth;
    renderChart(page['chart-host'], {
      dayView,
      window: selectedWindow,
      timeZone: settings.location.timeZone,
      thresholdFt: rules().thresholds.goodMaxFt,
      widthPx: drawnChartWidthPx,
      animate,
    });
  }

  function showDay(selectedWindow, { animate }) {
    const isoDate = selectedWindow?.localDate ?? shown.range.firstDate;
    shown.selectedWindow = selectedWindow;
    shown.dayView = buildDayView({ events: shown.events, isoDate, location: settings.location });

    page['chart-heading'].textContent = `Tide on ${formatDate(isoDate)}`;
    page['chart-caption'].textContent = describeChart({
      dayView: shown.dayView,
      window: selectedWindow,
      location: settings.location,
    });
    renderDayTable(page['day-table-body'], dayTableRows(shown.dayView, settings.location.timeZone));
    markSelectedWindow(page['window-groups'], selectedWindow?.lowMs ?? null);
    markSelectedDay(page['calendar-months'], selectedWindow?.localDate ?? null);
    drawSelectedDay({ animate });
  }

  function selectWindow(selectedWindow) {
    showDay(selectedWindow, { animate: true });
    // On a phone the chart sits above the list, so a tap far down the list
    // would otherwise change something the person cannot see.
    const chartBox = page['chart-section'].getBoundingClientRect();
    if (chartBox.top < 0 || chartBox.top > window.innerHeight * 0.6) {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      page['chart-section'].scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function showLoading() {
    page.summary.textContent = 'Loading tide predictions from NOAA…';
    page['after-dark'].textContent = '';
    page['saved-copy-note'].hidden = true;
    page['load-error'].hidden = true;
    setResultsHidden(true);
  }

  function showError(message) {
    page.summary.textContent = 'Tide predictions could not be loaded.';
    page['load-error-message'].textContent = message;
    page['load-error'].hidden = false;
  }

  function showResults({ events, source, savedAtMs }, ranges, nowMs) {
    const windowsIn = (range) =>
      findWindows({ events, location: settings.location, rules: rules(), ...range, nowMs });
    const { windows, afterDarkCount } = windowsIn(ranges.list);
    shown = { events, range: ranges.list, selectedWindow: null, dayView: null };

    page.summary.textContent = describeSummary({
      windows,
      days: settings.days,
      timeZone: settings.location.timeZone,
      thresholds: rules().thresholds,
    });
    page['after-dark'].textContent = describeAfterDark(afterDarkCount);
    page['saved-copy-note'].hidden = source !== 'stale-cache';
    page['saved-copy-note'].textContent = source === 'stale-cache' ? describeSavedCopy(savedAtMs, nowMs) : '';

    renderWindowList(page['window-groups'], {
      windows,
      timeZone: settings.location.timeZone,
      template: page['window-card-template'],
      onSelect: selectWindow,
    });
    page['empty-state'].hidden = windows.length > 0;
    page['empty-state'].textContent =
      settings.days < RANGE_DAY_OPTIONS.at(-1)
        ? 'Nothing to plan yet. Choose a longer range to look further ahead.'
        : 'Nothing to plan in this range.';

    const calendarMonths = buildCalendarMonths({
      windows: windowsIn(ranges.calendar).windows,
      ...ranges.calendar,
      todayDate: ranges.calendar.firstDate,
      timeZone: settings.location.timeZone,
    });
    renderCalendar(page['calendar-months'], { months: calendarMonths, onSelect: selectWindow });
    page['calendar-note'].textContent = describeCalendarRange(ranges.calendar.lastDate);
    const noOpenDays = describeNoOpenDays(calendarMonths);
    page['calendar-empty'].hidden = noOpenDays === null;
    page['calendar-empty'].textContent = noOpenDays ?? '';

    setResultsHidden(false);
    // The results must be visible before the chart is drawn: it is sized from
    // the width its host actually has on the page.
    showDay(windows.find((window) => !window.closure) ?? windows[0] ?? null, { animate: true });
  }

  async function load() {
    // A slow answer for an earlier choice must not overwrite a later one.
    latestLoadId += 1;
    const loadId = latestLoadId;
    const nowMs = Date.now();
    const ranges = rangesFrom(nowMs, settings.days, settings.location.timeZone);
    showLoading();
    try {
      const tides = await loadTideEvents({
        stationId: settings.location.noaaStationId,
        ...ranges.load,
        nowMs,
        storage,
      });
      if (loadId === latestLoadId) showResults(tides, ranges, nowMs);
    } catch (error) {
      if (loadId === latestLoadId) showError(error.message);
    }
  }

  buildControls();
  renderSettings();
  new ResizeObserver(() => {
    const widthPx = page['chart-host'].clientWidth;
    if (shown?.dayView && widthPx > 0 && widthPx !== drawnChartWidthPx) drawSelectedDay({ animate: false });
  }).observe(page['chart-host']);
  load();
}
