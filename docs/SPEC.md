# Mussel Time - specification

A static page that shows, on a calendar, a tide chart and a list, the daylight low tides worth a
mussel-gathering trip at Pillar Point, California, and marks the ones that fall inside a harvest
closure. This document describes the app as built in this repository.

## 1. Architecture

Frontend only. Plain HTML, CSS and JavaScript ES modules, with no build step, framework or npm
package. The browser calls one public API (NOAA tide predictions). Sunrise and sunset are computed in
the page, so there is no second service and no API key.

```
?loc, ?days ─> src/ui/app.js ─> src/data/noaa.js ─> NOAA CO-OPS API (or localStorage copy)
               │                  │
               │            src/domain/tides.js   parse events, half-cosine curve
               │            src/domain/sun.js     sunrise/sunset for lat/lng/date
               │            src/domain/windows.js tier, daylight, window, closure
               │            src/domain/map.js     map addresses for lat/lng
               ▼
   src/ui/calendar.js (month grids, paging)   src/ui/heightScale.js (ring colour for a height)
   src/ui/chart.js (SVG curve, labels, caption)   src/ui/windowList.js (summary, cards)
```

| Path | Responsibility |
|---|---|
| `src/config/locations.js` | Location records and the default location |
| `src/config/regulations.js` | Thresholds, window offsets, closures, notice text, source links, licence link |
| `src/domain/` | Pure rules: `sun.js`, `tides.js`, `windows.js`, `time.js`, `map.js` |
| `src/data/noaa.js` | URL builder, fetch with a 15 s timeout, localStorage cache |
| `src/ui/` | `app.js` (wiring, state), `calendar.js` (month-grid model, page maths and render), `heightScale.js` (colour stops, colour for a height, the key), `chart.js` (day view, label text and placement, render), `windowList.js` |
| `tests/` | `node --test` suites and a hand-written fixture in NOAA's shape |

**Adding a location:** add a record to `locations.js` (`id`, `name`, `region`, `lat`, `lng`,
`timeZone`, `noaaStationId`, `rulesId`). It is selected with `?loc=<id>`, and its map is built from
`lat` and `lng`. A new jurisdiction needs a matching rules entry in `regulations.js`.

## 2. Data and logic

**Tides.** `GET https://api.tidesandcurrents.noaa.gov/api/prod/datagetter` with
`product=predictions`, `interval=hilo`, `datum=MLLW`, `units=english`, `time_zone=gmt`,
`format=json`, `station=9414131` (Pillar Point Harbor), `begin_date` and `end_date` as `YYYYMMDD`,
and `application=mussel_time`. One request per visit feeds the calendar, the chart and the list: it
covers today through the same date 12 months later (day clamped, so Feb 29 runs to Feb 28), plus one
day before and one day after. The list's look-ahead range (360 days at most) is cut from that result,
so changing it never asks NOAA again.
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

Top to bottom: the headline and one line under it; Location; Calendar; the tide chart; the low-tide
windows list; Warnings and rules; the disclaimer. Wide screens keep that order and use the width
inside each section.

- **Location:** the location select, a "Fishing licence" link (new tab) and a "Warnings and rules"
  link to the section near the bottom, with the unknown-location, loading, saved-copy and load-error
  notices under them. Beside them (below, on a phone) an OpenStreetMap embed about 2.8 km across with
  a marker on the location, and an "Open in Maps" link (new tab). `map.js` builds both addresses from
  the location's `lat` and `lng`; there is no map library and no key.
- **Calendar:** one table per month for today through 12 months ahead, 13 grids in all, shown a page
  at a time: one month on a phone, two from 48rem wide, three from 72rem. The stylesheet states the
  count in `--months-per-page`; the grid lays out that many columns and the page draws that many
  months, redrawing when the count changes. Earlier and Later step one month, a label between them
  names the month or months on screen, and each button is marked unavailable (`aria-disabled`, so it
  keeps keyboard focus) at its end of the year. Paging never asks NOAA again. Days outside the year
  are muted.
- **Marks:** every open day has a ring of one width round its number, coloured by the low's height:
  orange at -1.0 ft, green at -2.0 ft and lower, blended in a straight line between
  the two. A hairline in the text colour on each side of the ring keeps it visible in both
  themes. The stops live once, in `heightScale.js`, and also draw the key: a gradient bar labelled
  -1.0 ft and -2.0 ft, beside the Closed, Today and Shown in chart samples. A closed day is a
  dashed, hatched square with no colour, and today has a short bar underneath. A marked day is a
  button named with its date, status and low (`data-date`, `data-tier`, `data-height`); pressing it
  shows that day's lowest window on the chart, frames the day and brings the chart into view. A line
  under the key says where the calendar ends, and a page with no open day says so.
- **Tide chart:** the curve for the selected day with night bands, the gathering window and the
  threshold line. The label at the low reads `Low: -1.0 ft @ 2:47 PM`, larger and bolder than the
  axis text. At the top, `Sunset 4:55 PM` in bold above a solid line down to the time axis, and
  `Sunrise 7:21 AM` more quietly above a dotted one. Sunrise is written left of its line and sunset
  right of its line; all three labels are measured in the browser and moved back inside the drawing,
  and apart from each other, when they would be cut off or collide. Under the curve: a legend, a
  one-sentence caption, and a table of that day's highs and lows (beside the chart from 62rem).
- **Low-tide windows:** a look-ahead choice (30, 90, 180 or 360 days, kept in `?days=`), a summary
  sentence, the after-dark count, a note on tiers, and window cards grouped by month. Best is a
  filled badge and Good an outlined one. A closed window is hatched with a dashed border, a
  struck-through date and a tinted strip naming the closure. Tapping a card shows its day on the
  chart; the card shows a pressed state.
- **Warnings and rules:** the notice text in a tinted callout with its two source links and the
  licence link.
- **Motion:** the curve draws in on selection and is skipped under `prefers-reduced-motion`, as is
  the smooth scroll to the chart.
- **Accessibility:** light and dark themes, 16 px minimum text, 44 px minimum controls, visible focus
  ring, and a text caption plus table for the chart. The ring colour is never the only signal: each
  day's name says its height.
- **States:** loading, empty range, NOAA unreachable with a Retry button, and NOAA unreachable with a
  saved copy (results shown with a note of their age).

## 4. Regulations data

`src/config/regulations.js` is the one place to change rules. To record an early start, an extension
or a biotoxin warning, add `{ start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', label, url }` to `advisories`.
The notice text, its two source links and the fishing licence link live in the same file.

## 5. Deployment and operations

- **Cloudflare Pages:** connect the repository, framework preset "None", no build command, output
  directory `/`. There are no environment variables or keys.
- **Other hosts:** any host that serves a folder of static files works unchanged, including a
  DigitalOcean static site with no build command.
- **Live since 2026-12-10:** https://mussels.furman.works and https://mussel-time.pages.dev, published
  by direct upload, with no repository connected. To publish the last commit, run
  `node scripts/publish.mjs`. It uploads `index.html` plus the stylesheet and `src/` under a folder
  named for the commit (`v/<commit>/`), so tests and notes are not uploaded and every version's files
  have a new address. That matters on the custom domain, which tells browsers to reuse saved copies of
  stylesheets and scripts for four hours without asking: at a fixed address, a returning visitor got
  the new page with old files and a broken layout.
- **Local:** `python3 -m http.server 8765` in the repository root, then open `http://127.0.0.1:8765/`.
  That server sends no caching header, so a browser can keep an old copy of one module beside new
  copies of the others. After editing a file, hard-reload (Cmd+Shift+R). Cloudflare Pages does not
  have this problem: it serves assets with `max-age=0, must-revalidate`.
  Modules do not load from `file://`.
- **Caching:** each NOAA response is kept in localStorage for 24 hours and reused; copies are pruned
  after 7 days. If NOAA cannot be reached, the newest saved copy for the station is shown.
- **Tests:** `npm test` (runs `node --test`).

## 6. Legal and safety wording

Shown in a tinted callout in the Warnings and rules section, near the bottom of the page and linked
from the Location section:

> Check before you go. California closes sport mussel harvesting every year from May 1 through
> October 31 (the CDPH annual mussel quarantine) and can start it early or extend it when toxins are
> found. Call the CDPH Biotoxin Information Line, 1-800-553-4133, before every trip. Limit 10 lb in
> the shell per day, by hand only, with a California fishing licence from age 16. Mussels may not be
> taken in Pillar Point State Marine Conservation Area or Montara State Marine Reserve; their
> shoreline starts at 37°29.733′ N and runs north, so confirm your exact spot is outside both.

Shown at the top of the page, as the headline and the line under it:

> Here We Go a 'Musseling.
>
> Please check local tides and warnings before entering the musseling area.

Shown in the footer:

> Tide times are NOAA predictions, not observations. Swell, wind and pressure change the real water
> level. Never turn your back on the ocean.

## 7. What has and has not been verified

- Verified: the rules above, by 132 unit tests; layout, themes, paging, selection and the chart labels
  in headless Chrome at 390 and 1280 px wide (also 320, 768 and 1024) with the NOAA request answered
  by generated data.
- Verified on 2026-12-11: one live load from the page. NOAA answered the single request for
  2026-12-10 to 2027-12-12 (a year plus the day either side) with 1,423 events.
- Verified on 2026-12-10: a live call to NOAA from the page, at the shorter ranges then in use. NOAA
  answered 200 with `access-control-allow-origin: *` and the `predictions` shape the parser expects. The same days
  requested in station local time matched the page's conversion from GMT for every shared event.
  A station that does not exist returns HTTP 400 with `{"error":{"message":...}}`, which the page
  reports through its error callout.
- Verified on 2026-12-10 against the live pages: the wording in section 6. Quarantine dates and the
  phone line from the CDPH annual mussel quarantine page; hand take (section 29.10), the licence age
  and the two protected areas' rules and boundary coordinates from CDFW pages; the 10 lb limit
  (section 29.55) from Cornell's Legal Information Institute copy of the regulation.
- Not verified against an outside source: sunrise and sunset times.
- Not verified: the embedded map in a desktop or phone browser. In headless Chrome its frame loaded,
  sized itself to the box and centred the marker, but the screenshot of it was incomplete.
- Not verified: that the fishing licence address opens the intended CDFW page. It was not opened
  during this work.
