import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import { MAP_STYLE_URL, RECOLOR_MAP } from '@/lib/config';

/** Our colours over the free style, the web's: calm land, white roads, yellow motorways. */
const COLORS: [layer: RegExp, color: unknown][] = [
  [/^background$/, '#f3f4f2'],
  [/^landuse_residential$/, '#e9ebee'],
  [/^(park|landcover_grass|landuse_pitch|landuse_track|landuse_cemetery)$/, '#d3edd4'],
  [/^landcover_wood$/, '#c4e6c8'],
  [/^landcover_sand$/, '#f6eed3'],
  [/^landuse_(school|hospital)$/, '#eceaf3'],
  [/^(water|waterway_(river|other|tunnel))$/, '#9ad6ef'],
  [/^aeroway_fill$/, '#e3e6ec'],
  [/^(road|bridge|tunnel)_motorway(_link)?_casing$/, '#ecb94f'],
  [/^(road|bridge|tunnel)_motorway(_link)?$/, '#ffd97d'],
  // White, Britain's A1 and A14 were lost on the light land.
  [/^(road|bridge|tunnel)_trunk_primary_casing$/, ['match', ['get', 'class'], 'trunk', '#e6c67c', '#d5dae2']],
  [/^(road|bridge|tunnel)_trunk_primary$/, ['match', ['get', 'class'], 'trunk', '#ffebb8', '#ffffff']],
  [/^(road|bridge|tunnel)_.*casing$/, '#d5dae2'],
  [/^(road|bridge|tunnel)_(link|secondary_tertiary|minor|street|service_track)$/, '#ffffff'],
  [/^building$/, '#e2e4e8'],
];
/** Shops and relief colours only get in the way of the parkings. */
const HIDDEN = /^(natural_earth|poi_r20|poi_r7|park_outline)$/;

export function restyle(style: StyleSpecification): StyleSpecification {
  const layers = style.layers
    .filter((l) => !HIDDEN.test(l.id))
    .map((l) => {
      const color = COLORS.find(([re]) => re.test(l.id))?.[1];
      return color && (l.type === 'background' || l.type === 'fill' || l.type === 'line')
        ? { ...l, paint: { ...l.paint, [`${l.type}-color`]: color } }
        : l;
    });
  return { ...style, layers: layers as StyleSpecification['layers'] };
}

/** Nothing in it: HERE's pictures go under "base-top", the jams under "traffic-top". */
const mark = (id: string) =>
  ({ id, type: 'background', paint: { 'background-color': '#000000', 'background-opacity': 0 } }) as const;
export const BASE_TOP = 'base-top';
export const HERE_STYLE: MapStyle = {
  style: {
    version: 8,
    // For the numbers on groups of parkings.
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {},
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#e9ebee' } },
      mark(BASE_TOP),
      mark('traffic-top'),
    ],
  },
  trafficTop: 'traffic-top',
  font: ['Noto Sans Bold'],
};

export interface MapStyle {
  style: StyleSpecification;
  /** The jams go under this layer: on the free map, under the names. */
  trafficTop?: string;
  /** A font the style has pictures of. */
  font?: string[];
}

export function readStyle(style: StyleSpecification, recolor: boolean): MapStyle {
  const shown = recolor ? restyle(style) : style;
  const labels = shown.layers.filter((l) => l.type === 'symbol');
  const font = labels
    .map((l) => l.layout?.['text-font'])
    .findLast((f): f is string[] => Array.isArray(f) && f.every((x) => typeof x === 'string'));
  return { style: shown, trafficTop: labels[0]?.id, font };
}

export async function loadMapStyle(): Promise<MapStyle> {
  const res = await fetch(MAP_STYLE_URL);
  if (!res.ok) throw new Error(`map style ${res.status}`);
  return readStyle((await res.json()) as StyleSpecification, RECOLOR_MAP);
}
