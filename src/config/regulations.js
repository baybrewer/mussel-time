const CDPH_QUARANTINE_URL =
  'https://www.cdph.ca.gov/Programs/CEH/DRSEM/Pages/EMB/Shellfish/Annual-Mussel-Quarantine.aspx';
const CDFW_PILLAR_POINT_MPA_URL = 'https://wildlife.ca.gov/Conservation/Marine/MPAs/Montara-Pillar-Point';
const CDFW_FISHING_LICENCE_URL = 'https://wildlife.ca.gov/Licensing/Fishing';

const REGULATIONS = {
  california: {
    // A low tide is worth a trip at or below goodMaxFt, and is one of the best at or below bestMaxFt.
    thresholds: { goodMaxFt: -1.0, bestMaxFt: -1.8 },
    windowOffsets: { minutesBeforeLow: 90, minutesAfterLow: 60 },

    // Month-day bounds, inclusive, repeating every year.
    recurringClosures: [
      {
        startMonthDay: '05-01',
        endMonthDay: '10-31',
        label: 'Annual mussel quarantine (CDPH)',
        url: CDPH_QUARANTINE_URL,
      },
    ],

    // Maintainers: add dated one-off closures here when CDPH starts the
    // quarantine early, extends it, or issues a biotoxin warning. Dates are
    // inclusive local dates at the location:
    // { start: 'YYYY-MM-DD', end: 'YYYY-MM-DD', label: '...', url: 'https://...' }
    advisories: [],

    noticeText:
      'Check before you go. California closes sport mussel harvesting every year from May 1 through October 31 (the CDPH annual mussel quarantine) and can start it early or extend it when toxins are found. Call the CDPH Biotoxin Information Line, 1-800-553-4133, before every trip. Limit 10 lb in the shell per day, by hand only, with a California fishing licence from age 16. Mussels may not be taken in Pillar Point State Marine Conservation Area or Montara State Marine Reserve; their shoreline starts at 37°29.733′ N and runs north, so confirm your exact spot is outside both.',
    sourceLinks: [
      { label: 'CDPH annual mussel quarantine', url: CDPH_QUARANTINE_URL },
      { label: 'CDFW Montara and Pillar Point marine protected areas', url: CDFW_PILLAR_POINT_MPA_URL },
    ],
    licenceLink: { label: 'Fishing licence', url: CDFW_FISHING_LICENCE_URL },
  },
};

export function rulesFor(rulesId) {
  return REGULATIONS[rulesId];
}
