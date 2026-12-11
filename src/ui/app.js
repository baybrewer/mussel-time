import { LOCATIONS, resolveLocation } from '../config/locations.js';
import { rulesFor } from '../config/regulations.js';
import { loadTideEvents } from '../data/noaa.js';
import { mapUrlsFor } from '../domain/map.js';
import { formatHeight } from '../domain/tides.js';
import { addDays, addMonths, formatDate, localDateOf } from '../domain/time.js';
import { findWindows } from '../domain/windows.js';
import {
  buildCalendarMonths,
  describeCalendarRange,
  describeNoOpenDays,
  markSelectedDay,
  pageOfMonths,
  renderCalendar,
  renderCalendarKey,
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
const MONTHS_LOADED = 12;
const HOUR_MS = 3600000;

export function readPageSettings(search) {
  const query = new URLSearchParams(search);
  const { location, unknownId } = resolveLocation(query.get('loc'));
  const requestedDays = RANGE_DAY_OPTIONS.find((option) => String(option) === query.get('days'));
  return {
    location,
    unknownLocationId: unknownId,
    days: requestedDays ?? DEFAULT_RANGE_DAYS,
  };
}

export function describeUnknownLocation(unknownLocationId, fallbackName) {
  return `There is no location called "${unknownLocationId}". Showing ${fallbackName} instead.`;
}

export function dateRangeFrom(nowMs, days, timeZone) {
  const firstDate = localDateOf(nowMs, timeZone);
  return { firstDate, lastDate: addDays(firstDate, days - 1) };
}

// One request feeds the calendar, the plot and the list. It reaches as far as
// the calendar pages, which is further than the longest list range.
export function loadRangeFrom(nowMs, timeZone) {
  const firstDate = localDateOf(nowMs, timeZone);
  return { firstDate, lastDate: addMonths(firstDate, MONTHS_LOADED) };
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
      'location-map',
      'map-link',
      'licence-link',
      'location-notice',
      'load-status',
      'saved-copy-note',
      'load-error',
      'load-error-message',
      'retry-button',
      'calendar-section',
      'calendar-key',
      'calendar-note',
      'calendar-earlier',
      'calendar-later',
      'calendar-range-label',
      'calendar-months',
      'calendar-empty',
      'chart-section',
      'chart-heading',
      'chart-host',
      'chart-caption',
      'legend-window',
      'legend-threshold',
      'day-table-body',
      'windows-section',
      'range-choices',
      'summary',
      'after-dark',
      'tiers-note',
      'empty-state',
      'window-groups',
      'window-card-template',
      'rules-text',
      'rules-links',
    ].map((id) => [id, document.getElementById(id)]),
  );
  const storage = browserStorage();

  let settings = readPageSettings(window.location.search);
  let latestLoadId = 0;
  let shown = null;
  let drawnChartWidthPx = 0;

  const rules = () => rulesFor(settings.location.rulesId);

  // The stylesheet decides how many months sit side by side at this width, and says so here.
  const monthsThatFit = () =>
    Number.parseInt(getComputedStyle(page['calendar-months']).getPropertyValue('--months-per-page'), 10) || 1;

  function setResultsHidden(isHidden) {
    page['calendar-section'].hidden = isHidden;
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

  function stepCalendar(stepButton, monthStep) {
    // An unavailable step is aria-disabled rather than disabled, so the button
    // keeps keyboard focus when a press lands on the first or last page.
    if (stepButton.getAttribute('aria-disabled') === 'true') return;
    shown.firstMonthIndex += monthStep;
    renderCalendarPage();
  }

  function buildControls() {
    for (const location of LOCATIONS) {
      const option = document.createElement('option');
      option.value = location.id;
      option.textContent = `${location.name}, ${location.region}`;
      page['location-select'].append(option);
    }
    page['location-select'].addEventListener('change', (event) => {
      setQueryParameter('loc', event.target.value);
      load();
    });

    for (const days of RANGE_DAY_OPTIONS) {
      const label = document.createElement('label');
      label.className = 'range-choice';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'days';
      radio.value = String(days);
      // The list is cut from tides already loaded. Reloading here would hide
      // the section that holds this control and drop keyboard focus from it.
      radio.addEventListener('change', () => {
        setQueryParameter('days', radio.value);
        if (shown) renderWindows();
      });
      const text = document.createElement('span');
      text.textContent = `${days} days`;
      label.append(radio, text);
      page['range-choices'].append(label);
    }

    page['calendar-earlier'].addEventListener('click', (event) => stepCalendar(event.currentTarget, -1));
    page['calendar-later'].addEventListener('click', (event) => stepCalendar(event.currentTarget, 1));
    renderCalendarKey(page['calendar-key']);

    page['retry-button'].addEventListener('click', () => {
      load();
      // Retry hides itself; without this the keyboard focus would fall back to
      // the top of the page.
      page['load-status'].focus();
    });
  }

  function buildRuleLink({ label, url }, { opensNewTab }) {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = url;
    link.textContent = label;
    if (opensNewTab) {
      link.target = '_blank';
      link.rel = 'noopener';
    }
    item.append(link);
    return item;
  }

  function renderSettings() {
    const { location } = settings;
    page['location-select'].value = location.id;
    for (const radio of page['range-choices'].querySelectorAll('input')) {
      radio.checked = radio.value === String(settings.days);
    }

    page['location-notice'].hidden = settings.unknownLocationId === null;
    // textContent, never markup: the value comes straight from the address bar.
    page['location-notice'].textContent =
      settings.unknownLocationId === null ? '' : describeUnknownLocation(settings.unknownLocationId, location.name);

    const mapUrls = mapUrlsFor(location);
    // Assigning the address it already has would reload the map on every change of range.
    if (page['location-map'].getAttribute('src') !== mapUrls.embedUrl) page['location-map'].src = mapUrls.embedUrl;
    page['location-map'].title = `Map of ${location.name}`;
    page['map-link'].href = mapUrls.openUrl;

    const { licenceLink, noticeText, sourceLinks, thresholds } = rules();
    page['licence-link'].href = licenceLink.url;
    page['licence-link'].textContent = licenceLink.label;
    page['rules-text'].textContent = noticeText;
    page['rules-links'].replaceChildren(
      ...sourceLinks.map((source) => buildRuleLink(source, { opensNewTab: false })),
      // The same link as the one beside the map, so it opens the same way.
      buildRuleLink(licenceLink, { opensNewTab: true }),
    );
    page['legend-threshold'].textContent = `${formatHeight(thresholds.goodMaxFt)} line`;
    page['tiers-note'].textContent = describeTiers(rules());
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
    const isoDate = selectedWindow?.localDate ?? shown.firstDate;
    shown.selectedWindow = selectedWindow;
    shown.dayView = buildDayView({ events: shown.events, isoDate, location: settings.location });

    page['chart-heading'].textContent = `Tide on ${formatDate(isoDate)}`;
    page['legend-window'].hidden = !selectedWindow || Boolean(selectedWindow.closure);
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
    // The plot sits below the calendar and above the list, so a tap on either
    // would otherwise change something the person cannot see.
    const chartBox = page['chart-section'].getBoundingClientRect();
    if (chartBox.top < 0 || chartBox.top > window.innerHeight * 0.6) {
      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      page['chart-section'].scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  }

  function renderCalendarPage() {
    const calendarPage = pageOfMonths(shown.calendarMonths, {
      firstIndex: shown.firstMonthIndex,
      monthsPerPage: shown.monthsPerPage,
    });
    shown.firstMonthIndex = calendarPage.firstIndex;

    renderCalendar(page['calendar-months'], { months: calendarPage.months, onSelect: selectWindow });
    markSelectedDay(page['calendar-months'], shown.selectedWindow?.localDate ?? null);
    page['calendar-range-label'].textContent = calendarPage.label;
    page['calendar-earlier'].setAttribute('aria-disabled', String(!calendarPage.canGoEarlier));
    page['calendar-later'].setAttribute('aria-disabled', String(!calendarPage.canGoLater));
    const noOpenDays = describeNoOpenDays(calendarPage.months);
    page['calendar-empty'].hidden = noOpenDays === null;
    page['calendar-empty'].textContent = noOpenDays ?? '';
  }

  function renderWindows() {
    const { location, days } = settings;
    const { windows, afterDarkCount } = findWindows({
      events: shown.events,
      location,
      rules: rules(),
      ...dateRangeFrom(shown.nowMs, days, location.timeZone),
      nowMs: shown.nowMs,
    });

    page.summary.textContent = describeSummary({
      windows,
      days,
      timeZone: location.timeZone,
      thresholds: rules().thresholds,
    });
    page['after-dark'].textContent = describeAfterDark(afterDarkCount);
    renderWindowList(page['window-groups'], {
      windows,
      timeZone: location.timeZone,
      template: page['window-card-template'],
      onSelect: selectWindow,
    });
    markSelectedWindow(page['window-groups'], shown.selectedWindow?.lowMs ?? null);
    page['empty-state'].hidden = windows.length > 0;
    page['empty-state'].textContent =
      days < RANGE_DAY_OPTIONS.at(-1)
        ? 'Nothing to plan yet. Choose a longer range to look further ahead.'
        : 'Nothing to plan in this range.';
  }

  function showLoading() {
    shown = null;
    page['load-status'].textContent = 'Loading tide predictions from NOAA…';
    page['load-status'].hidden = false;
    page['saved-copy-note'].hidden = true;
    page['load-error'].hidden = true;
    setResultsHidden(true);
  }

  function showError(message) {
    page['load-status'].textContent = 'Tide predictions could not be loaded.';
    page['load-error-message'].textContent = message;
    page['load-error'].hidden = false;
  }

  function showResults({ events, source, savedAtMs }, loadRange, nowMs) {
    const { location } = settings;
    const { windows } = findWindows({ events, location, rules: rules(), ...loadRange, nowMs });

    page['load-status'].hidden = true;
    page['saved-copy-note'].hidden = source !== 'stale-cache';
    page['saved-copy-note'].textContent = source === 'stale-cache' ? describeSavedCopy(savedAtMs, nowMs) : '';
    // The results must be visible before they are drawn: the calendar reads how
    // many months fit, and the plot is sized from the width its host really has.
    setResultsHidden(false);

    shown = {
      events,
      nowMs,
      firstDate: loadRange.firstDate,
      calendarMonths: buildCalendarMonths({
        windows,
        ...loadRange,
        todayDate: loadRange.firstDate,
        timeZone: location.timeZone,
      }),
      firstMonthIndex: 0,
      monthsPerPage: monthsThatFit(),
      selectedWindow: null,
      dayView: null,
    };
    page['calendar-note'].textContent = describeCalendarRange(loadRange.lastDate);
    renderCalendarPage();
    renderWindows();
    showDay(windows.find((window) => !window.closure) ?? windows[0] ?? null, { animate: true });
  }

  async function load() {
    // A slow answer for an earlier choice must not overwrite a later one.
    latestLoadId += 1;
    const loadId = latestLoadId;
    const nowMs = Date.now();
    const loadRange = loadRangeFrom(nowMs, settings.location.timeZone);
    showLoading();
    try {
      const tides = await loadTideEvents({
        stationId: settings.location.noaaStationId,
        ...loadRange,
        nowMs,
        storage,
      });
      if (loadId === latestLoadId) showResults(tides, loadRange, nowMs);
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
  new ResizeObserver(() => {
    if (!shown || monthsThatFit() === shown.monthsPerPage) return;
    shown.monthsPerPage = monthsThatFit();
    renderCalendarPage();
  }).observe(page['calendar-months']);
  load();
}
