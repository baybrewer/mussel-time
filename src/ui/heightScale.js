import { formatHeight } from '../domain/tides.js';

// Shallowest first. This one list feeds the ring on each open day and the key above the calendar.
const HEIGHT_COLOUR_STOPS = [
  { heightFt: -1.0, colour: '#f28c1e' },
  { heightFt: -2.0, colour: '#1e9e3e' },
];

const channelsOf = (hexColour) => [1, 3, 5].map((start) => Number.parseInt(hexColour.slice(start, start + 2), 16));

function blend(fromColour, toColour, fractionOfTheWay) {
  const from = channelsOf(fromColour);
  const to = channelsOf(toColour);
  const channels = from.map((channel, index) => Math.round(channel + (to[index] - channel) * fractionOfTheWay));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}

export function colourForHeight(heightFt) {
  const deeperIndex = HEIGHT_COLOUR_STOPS.findIndex((stop) => heightFt >= stop.heightFt);
  // Off either end of the scale, the colour stays at that end's stop.
  if (deeperIndex === -1) return HEIGHT_COLOUR_STOPS.at(-1).colour;
  if (deeperIndex === 0) return HEIGHT_COLOUR_STOPS[0].colour;
  const deeper = HEIGHT_COLOUR_STOPS[deeperIndex];
  const shallower = HEIGHT_COLOUR_STOPS[deeperIndex - 1];
  return blend(shallower.colour, deeper.colour, (shallower.heightFt - heightFt) / (shallower.heightFt - deeper.heightFt));
}

// Each stop sits where its height falls between the two ends, so the bar and the rings agree.
export function heightColourKey() {
  const shallowestFt = HEIGHT_COLOUR_STOPS[0].heightFt;
  const deepestFt = HEIGHT_COLOUR_STOPS.at(-1).heightFt;
  const bands = HEIGHT_COLOUR_STOPS.map((stop) => {
    const percentAlong = Math.round(((shallowestFt - stop.heightFt) / (shallowestFt - deepestFt)) * 100);
    return `${stop.colour} ${percentAlong}%`;
  });
  return {
    gradient: `linear-gradient(to right, ${bands.join(', ')})`,
    labels: HEIGHT_COLOUR_STOPS.map((stop) => formatHeight(stop.heightFt)),
  };
}
