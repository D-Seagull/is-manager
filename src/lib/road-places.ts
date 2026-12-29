import { MAX_PARKINGS, emptyParking, type ParkingDraft, type SavedParking } from '@/lib/day-plan';

/** [lat, lng] in degrees. */
export type LatLng = [number, number];

export type RoadPlaceKind = 'PARKING' | 'REST_AREA' | 'INDUSTRIAL';

/** A place from our copy of OpenStreetMap (POST /road-places/along). */
export interface RoadPlace {
  id: string;
  kind: RoadPlaceKind;
  country: string;
  lat: number;
  lng: number;
  name: string | null;
  /** Truck places. */
  capacity: number | null;
  /** null = not known. */
  fee: boolean | null;
  guarded: boolean | null;
  amenities: string[];
  openingHours: string | null;
  offKm: number;
  atKm: number;
}

/**
 * What a place is for the dispatcher: one colour each. "unknown" = nobody said
 * whether it costs anything; most rest areas are like that in OSM.
 */
export const CATEGORIES = ['free', 'paid', 'unknown', 'industrial'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Map colours: the map is light in both themes, so these don't switch. */
export const CATEGORY_COLOR: Record<Category, string> = {
  free: '#15803d',
  paid: '#1d4ed8',
  unknown: '#475569',
  industrial: '#7c3aed',
};

export interface MapPlace {
  id: string;
  category: Category;
  /** Saved by people (of any company), not just found in OSM. */
  confirmed: boolean;
  /** Row of the saved parking, when confirmed. */
  savedId: string | null;
  canDelete: boolean;
  /** A rest area or lay-by: OSM doesn't say that trucks may stop. */
  restArea: boolean;
  lat: number;
  lng: number;
  name: string;
  address: string;
  capacity: number | null;
  fee: boolean | null;
  guarded: boolean;
  amenities: string[];
  openingHours: string | null;
  /** People's comment. */
  note: string;
  /** From the route, and along it from the start (km). */
  offKm: number;
  atKm: number;
}

/** "48.74, 7.36" (also ";" or a space between) → a point; null if it isn't one. */
export function parseCoords(text: string | null | undefined): LatLng | null {
  const m = text?.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  // "55 040" is a Polish postcode: with only a space between, both need a point.
  if (!m || (!/[,;]/.test(m[0]) && !(m[1].includes('.') && m[2].includes('.')))) return null;
  const [lat, lng] = [Number(m[1]), Number(m[2])];
  return Math.abs(lat) <= 85 && Math.abs(lng) <= 180 ? [lat, lng] : null;
}

/** The way coordinates are kept in plans and stops. */
export const formatCoords = (p: { lat: number; lng: number }) =>
  `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;

const KM_PER_DEG = 111.32;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** How far a point is from the line, and how far along it (km). Same maths as the server's. */
export function locateOnLine(p: LatLng, line: LatLng[]): { offKm: number; atKm: number } {
  const k = KM_PER_DEG * Math.cos(rad(p[0]));
  const xy = (q: LatLng) => [(q[1] - p[1]) * k, (q[0] - p[0]) * KM_PER_DEG];
  if (line.length === 1) return { offKm: Math.hypot(...xy(line[0])), atKm: 0 };
  let best = { offKm: Infinity, atKm: 0 };
  let start = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = xy(line[i - 1]);
    const [bx, by] = xy(line[i]);
    const len = Math.hypot(bx - ax, by - ay);
    const t = len ? Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / len ** 2)) : 0;
    const offKm = Math.hypot(ax + t * (bx - ax), ay + t * (by - ay));
    if (offKm < best.offKm) best = { offKm, atKm: start + t * len };
    start += len;
  }
  return best;
}

export function categoryOf(p: { kind: string; fee: boolean | null }): Category {
  if (p.kind === 'INDUSTRIAL') return 'industrial';
  return p.fee === null ? 'unknown' : p.fee ? 'paid' : 'free';
}

const fromRoad = (p: RoadPlace): MapPlace => ({
  id: p.id,
  category: categoryOf(p),
  confirmed: false,
  savedId: null,
  canDelete: false,
  restArea: p.kind === 'REST_AREA',
  lat: p.lat,
  lng: p.lng,
  name: p.name ?? '',
  address: '',
  capacity: p.capacity,
  fee: p.fee,
  guarded: p.guarded === true,
  amenities: p.amenities,
  openingHours: p.openingHours,
  note: '',
  offKm: p.offKm,
  atKm: p.atKm,
});

/** A saved parking this close to an OSM one is the same place. */
const SAME_KM = 0.15;

/**
 * Everything within `km` of the line, in the order it comes on the way: the
 * confirmed (saved) places and the OSM ones they don't already cover. What a
 * saved place doesn't say (fee, showers…) is taken from its OSM twin.
 */
export function placesNear(
  line: LatLng[],
  km: number,
  road: RoadPlace[],
  saved: SavedParking[],
): MapPlace[] {
  if (!line.length) return [];
  const osm = road.map(fromRoad).filter((p) => p.offKm <= km);
  const covered = new Set<string>();
  const confirmed: MapPlace[] = [];
  for (const s of saved) {
    const at = parseCoords(s.coords);
    if (!at) continue;
    const { offKm, atKm } = locateOnLine(at, line);
    if (offKm > km) continue;
    const industrial = s.kind === 'INDUSTRIAL';
    let twin: MapPlace | null = null;
    let best = SAME_KM;
    for (const p of osm) {
      if ((p.category === 'industrial') !== industrial) continue;
      if (Math.abs(p.lat - at[0]) > 0.002) continue;
      const d = locateOnLine([p.lat, p.lng], [at]).offKm;
      if (d >= SAME_KM) continue;
      covered.add(p.id);
      if (d < best) [twin, best] = [p, d];
    }
    const fee = s.fee ?? twin?.fee ?? null;
    confirmed.push({
      id: `saved:${s.id}`,
      category: categoryOf({ kind: s.kind, fee }),
      confirmed: true,
      savedId: s.id,
      canDelete: !!s.canDelete,
      restArea: false,
      lat: at[0],
      lng: at[1],
      name: s.name,
      address: s.address ?? '',
      capacity: twin?.capacity ?? null,
      fee,
      guarded: s.guarded,
      amenities: twin?.amenities ?? [],
      openingHours: twin?.openingHours ?? null,
      note: s.note ?? '',
      offKm,
      atKm,
    });
  }
  return [...confirmed, ...osm.filter((p) => !covered.has(p.id))].sort(
    (a, b) => a.atKm - b.atKm || a.offKm - b.offKm,
  );
}

export interface PlaceFilter {
  categories: Category[];
  shower: boolean;
  toilets: boolean;
  /** Only the confirmed ones. */
  confirmed: boolean;
}

/** Industrial zones are a hint, not a parking: off until asked for. */
export const DEFAULT_FILTER: PlaceFilter = {
  categories: CATEGORIES.filter((c) => c !== 'industrial'),
  shower: false,
  toilets: false,
  confirmed: false,
};

export function filterPlaces(places: MapPlace[], f: PlaceFilter): MapPlace[] {
  return places.filter(
    (p) =>
      f.categories.includes(p.category) &&
      (!f.confirmed || p.confirmed) &&
      (!f.shower || p.amenities.includes('shower')) &&
      (!f.toilets || p.amenities.includes('toilets')),
  );
}

export const toParkingDraft = (p: MapPlace): ParkingDraft => ({
  name: p.name,
  address: p.address,
  coords: formatCoords(p),
  guarded: p.guarded,
});

/** The same spot (names repeat: OSM is full of "TIR"). */
const isAt = (k: ParkingDraft, p: { lat: number; lng: number }) => {
  const at = parseCoords(k.coords);
  return !!at && locateOnLine(at, [[p.lat, p.lng]]).offKm < 0.02;
};

/** Is this place among the plan's parkings? */
export const inPlan = (p: { lat: number; lng: number }, parkings: ParkingDraft[]): boolean =>
  parkings.some((k) => isAt(k, p));

const isBlank = (k: ParkingDraft) => !k.name.trim() && !k.address.trim() && !k.coords.trim();

/** Into the first empty row of the form, else as one more option; never twice. */
export function addParking(parkings: ParkingDraft[], p: ParkingDraft): ParkingDraft[] {
  const at = parseCoords(p.coords);
  if (at && parkings.some((k) => isAt(k, { lat: at[0], lng: at[1] }))) return parkings;
  const blank = parkings.findIndex(isBlank);
  if (blank >= 0) return parkings.map((k, i) => (i === blank ? p : k));
  return parkings.length < MAX_PARKINGS ? [...parkings, p] : parkings;
}

/** Take the parking at this spot out; the form keeps at least one row. */
export function removeParkingAt(
  parkings: ParkingDraft[],
  p: { lat: number; lng: number },
): ParkingDraft[] {
  const left = parkings.filter((k) => !isAt(k, p));
  return left.length ? left : [emptyParking()];
}

/** A point the dispatcher put on the route: the road has to pass through it. */
export interface Via {
  id: string;
  at: LatLng;
  /** The trip's stop it comes after; "" = before them all (or there are none). */
  after: string;
  /** Set when it came from an address or a parking. */
  label?: string;
}

export interface Waypoint<S> {
  /** One of the two is set. */
  stop: S | null;
  via: Via | null;
}

/** The stops with the dispatcher's points between them, in driving order. */
export function waypointsOf<S extends { id: string }>(stops: S[], vias: Via[]): Waypoint<S>[] {
  const after = (id: string) => vias.filter((v) => v.after === id).map((via) => ({ stop: null, via }));
  return [...after(''), ...stops.flatMap((stop) => [{ stop, via: null }, ...after(stop.id)])];
}

/** The other way round: rows in a new order, back to stops and points. */
export function fromWaypoints<S extends { id: string }>(rows: Waypoint<S>[]): { order: string[]; vias: Via[] } {
  const order: string[] = [];
  const vias: Via[] = [];
  for (const { stop, via } of rows) {
    if (stop) order.push(stop.id);
    else if (via) vias.push({ ...via, after: order.at(-1) ?? '' });
  }
  return { order, vias };
}

/** Stops in the dispatcher's order; those it doesn't name keep their places. */
export function applyOrder<S extends { id: string }>(stops: S[], order: string[] = []): S[] {
  const named = order.flatMap((id) => stops.find((s) => s.id === id) ?? []);
  return stops.map((s) => (order.includes(s.id) ? named.shift()! : s));
}

/**
 * Add a point to the route. `grab` = where on the line it was pulled from (or
 * the point itself): it goes between the waypoints around that place.
 */
export function insertVia(
  stops: { id: string; at: LatLng }[],
  vias: Via[],
  line: LatLng[],
  grab: LatLng,
  via: Omit<Via, 'after'>,
): Via[] {
  const way = waypointsOf(stops, vias);
  if (!way.length) return [{ ...via, after: '' }];
  const from = locateOnLine(grab, line).atKm;
  let i = 0;
  // The last waypoint stays last, however far the point is.
  while (i + 1 < way.length - 1 && locateOnLine((way[i + 1].stop ?? way[i + 1].via!).at, line).atKm <= from) i++;
  const prev = way[i];
  if (prev.stop) return [{ ...via, after: prev.stop.id }, ...vias];
  const k = vias.indexOf(prev.via!);
  return [...vias.slice(0, k + 1), { ...via, after: vias[k].after }, ...vias.slice(k + 1)];
}

/** Id of the truck's own position among the route's stops. */
export const HERE = 'here';

/**
 * The stop a truck goes to next, as far as we know: with the load on, the
 * first one after the last loading. The dispatcher can pick another.
 */
export function nextStopId(stops: { id: string; type: string }[], loaded: boolean): string | null {
  const from = loaded ? stops.findLastIndex((s) => s.type === 'LOADING') + 1 : 0;
  return (stops[from] ?? stops.at(-1))?.id ?? null;
}

/**
 * The dispatcher's points put back where they belong when what they hung on is
 * gone: editing a trip gives its stops new ids, and the truck's position is
 * forgotten after some hours (or entered anew).
 */
export function anchorVias(
  stops: { id: string; at: LatLng | null }[],
  vias: Via[],
  /** The stop the truck goes to. */
  nextId: string | null,
  here: LatLng | null | undefined,
): Via[] {
  const known = (v: Via) => !v.after || v.after === HERE || stops.some((s) => s.id === v.after);
  const onMap = stops.flatMap((s) => (s.at ? [{ id: s.id, at: s.at }] : []));
  const line = onMap.map((s) => s.at);
  const all = vias
    .filter((v) => !known(v))
    .reduce(
      (list, { id, at, label }) =>
        onMap.length ? insertVia(onMap, list, line, at, { id, at, label }) : [...list, { id, at, label, after: '' }],
      vias.filter(known),
    );

  const next = stops.findIndex((s) => s.id === nextId);
  const before = stops[next - 1]?.id ?? '';
  if (!here) return all.map((v) => (v.after === HERE ? { ...v, after: before } : v));
  // On the truck's present leg: the points still ahead of it stay on the way.
  const goal = stops[next]?.at;
  const toGoal = (p: LatLng) => locateOnLine(p, [goal!]).offKm;
  return all.flatMap((v) => {
    if (v.after === before && (!goal || toGoal(v.at) < toGoal(here))) return [{ ...v, after: HERE }];
    return v.after ? [v] : [];
  });
}

/** The route changed by hand for a trip (the trip itself stays as it is). */
export interface RouteNote {
  vias: Via[];
  /** Stops in another order. */
  order?: string[];
  /** Positions of stops that have none in the trip, by id and by address. */
  placed?: Record<string, LatLng>;
}

/** What the road is chosen for (metres, metres, tonnes). */
export interface Vehicle {
  height: number;
  length: number;
  weight: number;
  avoidFerries: boolean;
}

/** A tractor with a semi-trailer at the EU's legal limits. */
export const DEFAULT_VEHICLE: Vehicle = { height: 4, length: 16.5, weight: 40, avoidFerries: false };
/** Same limits as the server's. */
export const VEHICLE_LIMITS = { height: [1.5, 5], length: [4, 30], weight: [1, 70] } as const;

/** Where the dispatcher said the truck is. */
export interface TruckPosition {
  at: LatLng;
  /** When it was entered (ms). */
  time: number;
  /** The stop it goes to; null = not chosen. */
  next: string | null;
}

/** What the dispatcher set by hand on the map (kept on the server, per person). */
export interface MapNotes {
  route: RouteNote | null;
  vehicle: Vehicle | null;
  position: TruckPosition | null;
}
