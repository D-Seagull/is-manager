import type { MapStop } from '@/hooks/use-trip-route';
import type { MapLook } from '@/lib/map-look';
import type { LatLng, MapPlace, Via } from '@/lib/road-places';

/** What the map draws and what it reports back. No native import here. */
export interface ParkingMapProps {
  line: LatLng[];
  /** The real road, not a straight line between the stops. */
  road: boolean;
  stops: MapStop[];
  places: MapPlace[];
  selectedId: string | null;
  /** The next tap gives a position instead of picking a place. */
  placing: boolean;
  look: MapLook;
  /** Opens HERE's pictures; null = only the free map, undefined = not known yet. */
  ticket: string | null | undefined;
  /** Points put on the route by hand. */
  vias: Via[];
  /** The view goes back to the whole route when this changes. */
  fitKey: string;
  /** The line is about to change: the view waits for it. */
  routing: boolean;
  /** Fly close to a point; a new object = fly again. */
  focus: { at: LatLng; zoom?: number } | null;
  /** Measuring: a tap puts the next point; null = the ruler is off. */
  ruler: { points: LatLng[]; line: LatLng[]; road: boolean } | null;
  /** Covered by the buttons on top and the panel below. */
  covered: { top: number; bottom: number };
  onRulerAdd: (at: LatLng) => void;
  onRulerMove: (index: number, at: LatLng) => void;
  onRulerRemove: (index: number) => void;
  onSelect: (id: string) => void;
  onPlace: (at: LatLng) => void;
  onMoveVia: (id: string, at: LatLng) => void;
  onVia: (id: string) => void;
  /** A long press; `placeId` = the parking under the finger. */
  onMenu: (at: LatLng, placeId: string | null) => void;
}
