import { API_URL } from '@/lib/config';

/** HERE's looks of the map, as the server names them; "osm" = the free map. */
export const MAP_VIEWS = ['normal', 'truck', 'satellite', 'terrain', 'night', 'osm'] as const;
export type MapView = (typeof MAP_VIEWS)[number];

export interface MapLook {
  view: MapView;
  /** Weight, height and other truck signs. */
  signs: boolean;
  /** Jams of this minute. */
  traffic: boolean;
}

export const DEFAULT_LOOK: MapLook = { view: 'truck', signs: true, traffic: false };

/** HERE's pictures come through our server, which adds the key; the ticket opens them. */
const tiles = (layer: string, ticket: string, ...more: (string | false)[]) =>
  `${API_URL}/road-places/here/${layer}/{z}/{x}/{y}?${[`ticket=${ticket}`, ...more].filter(Boolean).join('&')}`;

export interface Pictures {
  /** Changes with the pictures. */
  id: string;
  url: string;
}

/** What to draw under the route: null = the free map, or no jams. */
export function picturesOf({ view, signs, traffic }: MapLook, ticket: string | null) {
  return {
    base:
      ticket && view !== 'osm'
        ? { id: `here-${view}${signs ? '-signs' : ''}`, url: tiles(view, ticket, 'sharp=1', signs && 'signs=1') }
        : null,
    traffic: ticket && traffic ? { id: 'here-traffic', url: tiles('traffic', ticket) } : null,
  } satisfies Record<string, Pictures | null>;
}
