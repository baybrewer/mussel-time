# Mussel Time - specification

A static page that lists the daylight low tides worth a mussel-gathering trip at Pillar Point,
California, and marks the ones that fall inside a harvest closure. This document describes the app as
built in this repository.

## 1. Architecture

Frontend only. Plain HTML, CSS and JavaScript ES modules, with no build step, framework or npm
package. The browser calls one public API (NOAA tide predictions). Sunrise and sunset are computed in
the page, so there is no second service and no API key.

```
?loc, ?days, ?view ─> src/ui/app.js ─> src/data/noaa.js ─> NOAA CO-OPS API (or localStorage copy)
                    │                  │
                    │            src/domain/tides.js   parse events, half-cosine curve
                    │            src/domain/sun.js     sunrise/sunset for lat/lng/date
                    │            src/domain/windows.js tier, daylight, window, closure
                    ▼
        src/ui/windowList.js (summary, cards)   src/ui/chart.js (SVG curve, caption)
        src/ui/calendar.js (month grids)
```

| Path | Responsibility |
|---|---|
| `src/config/locations.js` | Location records and the default location |
| `src/config/regulations.js` | Thresholds, window offsets, closures, notice text, source links |
| `src/domain/` | Pure rules: `sun.js`, `tides.js`, `windows.js`, `time.js` |
| `src/data/noaa.js` | URL builder, fetch with a 15 s timeout, localStorage cache |
| `src/ui/` | `app.js` (wiring, state), `windowList.js`, `calendar.js` (month-grid model and its render), `chart.js` |
| `tests/` | `node --test` suites and a hand-written fixture in NOAA's shape |

**Adding a location:** add a record to `locations.js` (`id`, `name`, `region`, `lat`, `lng`,
`timeZone`, `noaaStationId`, `rulesId`). It is selected with `?loc=<id>`. A new jurisdiction needs a
matching rules entry in `regulations.js`.

## 2. Data and logic

**Tides.** `GET https://api.tidesandcurrents.noaa.gov/api/prod/datagetter` with
`product=predictions`, `interval=hilo`, `datum=MLLW`, `units=english`, `time_zone=gmt`,
`format=json`, `station=9414131` (Pillar Point Harbor), `begin_date` and `end_date` as `YYYYMMDD`,
and `application=mussel_time`. The request runs from one day before the range to one day after it.
One request serves both views: its range is the longer of the look-ahead range and the calendar's
three months, and the list and the calendar are each cut from that one result.
NOAA limits high/low predictions to one year per request; the longest range offered is 360 days.
Each event is `{ "t": "YYYY-MM-DD HH:MM", "v": "<feet>", "type": "H" | "L" }`, with `t` in GMT.

**Time.** Every instant is held as UTC. Display and calendar-date grouping go through
`Intl.DateTimeFormat` with the location's zone (`America/Los_Angeles`), so daylight saving is handled
by the browser and a viewer in another zone still sees Pillar Point time.

**Sun.** `sun.js` implements NOAA's solar calculator (zenith 90.833 degrees) from latitude,
longitude and date.

**Rules** (values live in `regulations.js`):

| Rule | Definition |
|---|---|
| Candidate | A low tide with height h <= -1.0 ft |
| Tier | Best when h <= -1.8 ft; Good when -1.8 < h <= -1.0 ft |
| Daylight | The low-tide instant is between sunrise and sunset, inclusive, on its local date. Others are counted in one line and not listed |
| Window | Start = later of sunrise and low - 90 min. End = earlier of sunset and low + 60 min |
| Closure | Local date within May 1 - Oct 31 of any year, or within a dated entry in `advisories`. Closed windows are shown, marked, and left out of the trip count |
| Curve | Half cosine between consecutive high and low events |

**Worked sample day** (2026-12-26, from the test fixture, which is hand-written and not real NOAA
output):

| Step | Value |
|---|---|
| Events (PST) | Low 3:26 AM 3.0 ft; High 9:27 AM 6.8 ft; Low 4:12 PM -1.4 ft; High 11:30 PM 4.7 ft |
| Candidate | The 4:12 PM low, since -1.4 <= -1.0. The 3:26 AM low is not |
| Tier | Good, since -1.8 < -1.4 |
| Sun | Rise 7:23 AM, set 4:58 PM. 4:12 PM is in daylight |
| Window | 2:42 PM (low - 90 min) to 4:58 PM (sunset, earlier than 5:12 PM) |
| Closure | None in December. Result: one open trip |

## 3. Interface

Top to bottom: name and a one-line instruction; location select and a look-ahead choice (30, 90, 180
or 360 days, kept in `?days=`); a summary sentence and the after-dark count; the rules callout; the
tide chart for the selected day with a caption and a table of that day's highs and lows; a List /
Calendar switch (kept in `?view=`, list by default); window cards grouped by month, or the calendar;
the disclaimer. On wide screens the chart sits left and the callout and cards or calendar right.

- **Tiers:** Best is a filled badge, Good an outlined one, so they differ by more than colour.
- **Closed windows:** hatched, dashed border, struck-through date and a tinted strip naming the closure.
- **Selection:** tapping a card redraws the chart for that day; the card shows a pressed state.
- **Calendar:** one table per month from today to the same date three months later (day clamped, so
  Nov 30 runs to Feb 28), whatever the look-ahead range; the summary and list keep that range. Days
  outside the three months are muted. A Good day has a ring round its number, a Best day a heavier
  ring, a closed day a dashed, hatched square, and today a short bar underneath; a legend above the
  grids names those marks and the frame of the day on the chart, a line under it says where the
  calendar ends, and a calendar with no open day says so. A marked day is a button that selects
  its lowest window exactly as its card does, and is framed while that day is on the chart. Months
  sit two abreast beside the chart from 67rem wide, and stack on a phone.
- **Motion:** the curve draws in on selection and is skipped under `prefers-reduced-motion`.
- **Accessibility:** light and dark themes, 16 px minimum text, 44 px minimum controls, visible focus
  ring, and a text caption plus table for everything the chart shows.
- **States:** loading, empty range, NOAA unreachable with a Retry button, and NOAA unreachable with a
  saved copy (results shown with a note of their age).

## 4. Regulations data

`src/config/regulations.js` is the one place to change rules. To record an early start, an extension
or a biotoxin warning, add `{ start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', label, url }` to `advisories`.
The notice text and its two source links live in the same file.

## 5. Deployment and operations

- **Cloudflare Pages:** connect the repository, framework preset "None", no build command, output
  directory `/`. There are no environment variables or keys.
- **Other hosts:** any host that serves a folder of static files works unchanged, including a
  DigitalOcean static site with no build command.
- **Live since 2026-12-10:** https://mussel-time.pages.dev, published by direct upload, with no
  repository connected. To publish a change, copy `index.html`, `styles.css` and `src/` into an empty
  folder and run `wrangler pages deploy <folder> --project-name mussel-time --branch main` there, so
  tests and notes are not uploaded.
- **Local:** `python3 -m http.server 8765` in the repository root, then open `http://127.0.0.1:8765/`.
  That server sends no caching header, so a browser can keep an old copy of one module beside new
  copies of the others. After editing a file, hard-reload (Cmd+Shift+R). Cloudflare Pages does not
  have this problem: it serves assets with `max-age=0, must-revalidate`.
  Modules do not load from `file://`.
- **Caching:** each NOAA response is kept in localStorage for 24 hours and reused; copies are pruned
  after 7 days. If NOAA cannot be reached, the newest saved copy for the station is shown.
- **Tests:** `npm test` (runs `node --test`).

## 6. Legal and safety wording

Shown in a tinted callout beside the results:

> Check before you go. California closes sport mussel harvesting every year from May 1 through
> October 31 (the CDPH annual mussel quarantine) and can start it early or extend it when toxins are
> found. Call the CDPH Biotoxin Information Line, 1-800-553-4133, before every trip. Limit 10 lb in
> the shell per day, by hand only, with a California fishing licence from age 16. Mussels may not be
> taken in Pillar Point State Marine Conservation Area or Montara State Marine Reserve; their
> shoreline starts at 37°29.733′ N and runs north, so confirm your exact spot is outside both.

Shown in the footer:

> Tide times are NOAA predictions, not observations. Swell, wind and pressure change the real water
> level. Never turn your back on the ocean.

## 7. What has and has not been verified

- Verified: the rules above, by 107 unit tests; layout, themes, interaction and error states, in
  headless Chrome at 390 and 1280 px wide with the NOAA request answered by generated data.
- Verified on 2026-12-10: a live call to NOAA from the page, at 30 and 360 days. NOAA answered 200
  with `access-control-allow-origin: *` and the `predictions` shape the parser expects. The same days
  requested in station local time matched the page's conversion from GMT for every shared event.
  A station that does not exist returns HTTP 400 with `{"error":{"message":...}}`, which the page
  reports through its error callout.
- Verified on 2026-12-10 against the live pages: the wording in section 6. Quarantine dates and the
  phone line from the CDPH annual mussel quarantine page; hand take (section 29.10), the licence age
  and the two protected areas' rules and boundary coordinates from CDFW pages; the 10 lb limit
  (section 29.55) from Cornell's Legal Information Institute copy of the regulation.
- Not verified against an outside source: sunrise and sunset times.
