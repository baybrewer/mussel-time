const OPEN_STREET_MAP = 'https://www.openstreetmap.org';
// About 1.4 km north and south of the point, and the same distance east and west.
const HALF_BOX_LATITUDE_DEGREES = 0.0125;
const FULL_MAP_ZOOM = 15;

// Four decimals of a degree is about 10 m, finer than the map can show at this size.
const degrees = (value) => String(Number(value.toFixed(4)));

export function mapUrlsFor({ lat, lng }) {
  // A degree of longitude shrinks towards the poles, so the box is widened to stay square on the ground.
  const halfBoxLongitudeDegrees = HALF_BOX_LATITUDE_DEGREES / Math.cos((lat * Math.PI) / 180);
  const box = [
    lng - halfBoxLongitudeDegrees,
    lat - HALF_BOX_LATITUDE_DEGREES,
    lng + halfBoxLongitudeDegrees,
    lat + HALF_BOX_LATITUDE_DEGREES,
  ];
  const point = { lat: degrees(lat), lng: degrees(lng) };
  return {
    embedUrl:
      `${OPEN_STREET_MAP}/export/embed.html?bbox=${box.map(degrees).join(',')}` +
      `&layer=mapnik&marker=${point.lat},${point.lng}`,
    openUrl: `${OPEN_STREET_MAP}/?mlat=${point.lat}&mlon=${point.lng}#map=${FULL_MAP_ZOOM}/${point.lat}/${point.lng}`,
  };
}
