import { readFileSync } from 'node:fs';

// Written by hand in the shape NOAA CO-OPS returns for interval=hilo with
// time_zone=gmt. The values are plausible for Pillar Point in late December
// but are not NOAA's real predictions.
export function loadNoaaFixture() {
  return JSON.parse(readFileSync(new URL('./fixtures/noaa-hilo-2026-12.json', import.meta.url), 'utf8'));
}
