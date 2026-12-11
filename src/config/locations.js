export const LOCATIONS = [
  {
    id: 'pillar-point',
    name: 'Pillar Point',
    region: 'Half Moon Bay, California',
    lat: 37.495,
    lng: -122.497,
    timeZone: 'America/Los_Angeles',
    noaaStationId: '9414131',
    rulesId: 'california',
  },
];

export const DEFAULT_LOCATION_ID = 'pillar-point';

// unknownId is handed back so the page can tell the person their link named a
// place it does not have, instead of silently showing somewhere else.
export function resolveLocation(requestedId) {
  const requested = LOCATIONS.find((location) => location.id === requestedId);
  if (requested) return { location: requested, unknownId: null };
  const fallback = LOCATIONS.find((location) => location.id === DEFAULT_LOCATION_ID);
  return { location: fallback, unknownId: requestedId ?? null };
}
