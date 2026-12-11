import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LOCATION_ID, LOCATIONS, resolveLocation } from '../src/config/locations.js';
import { rulesFor } from '../src/config/regulations.js';

test('Pillar Point is the default location and reads its tides from NOAA station 9414131', () => {
  const { location, unknownId } = resolveLocation(null);
  assert.equal(DEFAULT_LOCATION_ID, 'pillar-point');
  assert.equal(unknownId, null);
  assert.deepEqual(location, {
    id: 'pillar-point',
    name: 'Pillar Point',
    region: 'Half Moon Bay, California',
    lat: 37.495,
    lng: -122.497,
    timeZone: 'America/Los_Angeles',
    noaaStationId: '9414131',
    rulesId: 'california',
  });
  assert.equal(LOCATIONS.length, 1);
});

test('a known location id selects that location', () => {
  assert.equal(resolveLocation('pillar-point').location.name, 'Pillar Point');
  assert.equal(resolveLocation('pillar-point').unknownId, null);
});

test('an unknown location id falls back to the default and is handed back for the notice', () => {
  const { location, unknownId } = resolveLocation('<img src=x onerror=alert(1)>');
  assert.equal(location.id, 'pillar-point');
  assert.equal(unknownId, '<img src=x onerror=alert(1)>');
});

test('an object-property name is not mistaken for a location', () => {
  assert.equal(resolveLocation('constructor').unknownId, 'constructor');
});

test('California rules carry the thresholds, window offsets, closure and sources', () => {
  const rules = rulesFor('california');
  assert.deepEqual(rules.thresholds, { goodMaxFt: -1.0, bestMaxFt: -1.8 });
  assert.deepEqual(rules.windowOffsets, { minutesBeforeLow: 90, minutesAfterLow: 60 });
  assert.equal(rules.recurringClosures[0].label, 'Annual mussel quarantine (CDPH)');
  assert.deepEqual(rules.advisories, []);
  assert.equal(
    rules.noticeText,
    'Check before you go. California closes sport mussel harvesting every year from May 1 through October 31 (the CDPH annual mussel quarantine) and can start it early or extend it when toxins are found. Call the CDPH Biotoxin Information Line, 1-800-553-4133, before every trip. Limit 10 lb in the shell per day, by hand only, with a California fishing licence from age 16. Mussels may not be taken in Pillar Point State Marine Conservation Area or Montara State Marine Reserve; their shoreline starts at 37°29.733′ N and runs north, so confirm your exact spot is outside both.',
  );
  assert.deepEqual(
    rules.sourceLinks.map((link) => link.url),
    [
      'https://www.cdph.ca.gov/Programs/CEH/DRSEM/Pages/EMB/Shellfish/Annual-Mussel-Quarantine.aspx',
      'https://wildlife.ca.gov/Conservation/Marine/MPAs/Montara-Pillar-Point',
    ],
  );
});

test('California rules link to the official fishing licence page', () => {
  assert.deepEqual(rulesFor('california').licenceLink, {
    label: 'Fishing licence',
    url: 'https://wildlife.ca.gov/Licensing/Fishing',
  });
});
