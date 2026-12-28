import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { SavedParking } from '@/lib/day-plan';
import { formatCoords, parseCoords, type LatLng, type RoadPlace, type Vehicle } from '@/lib/road-places';

/** Truck parkings, rest areas and industrial zones within `km` of the line. */
export function useRoadPlaces(line: LatLng[], km: number, ready: boolean) {
  return useQuery<{ truncated: boolean; places: RoadPlace[] }>({
    queryKey: ['road-places', line, km],
    queryFn: async () =>
      // One known point = the places around it (the server wants a line).
      (await api.post('/road-places/along', { line: line.length === 1 ? [line[0], line[0]] : line, km })).data,
    enabled: ready && line.length > 0,
    // The copy is refreshed once a week.
    staleTime: 60 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/** Whose map to draw: `ticket` opens HERE's pictures, null = the free map. */
export function useMapSource() {
  const query = useQuery<{ here: boolean; ticket?: string | null }>({
    queryKey: ['map-source'],
    queryFn: async () => (await api.get('/road-places/map-source', { timeout: 6_000 })).data,
    staleTime: 10 * 60_000,
    // The ticket is good until tomorrow night; a screen can stay open longer.
    refetchInterval: 6 * 60 * 60_000,
    // An older server doesn't know the question.
    retry: false,
  });
  return query.isPending ? undefined : ((query.data?.here && query.data.ticket) || null);
}

export interface TruckRoute {
  line: LatLng[];
  km: number;
  minutes: number;
  /** Between each two points asked for, in order. */
  legs: { km: number; minutes: number }[];
  /** Signs this truck breaks on the way, "3.5 t"; an older server sends none. */
  limits?: string[];
}

/** The truck's road through the stops; null = not available, draw a straight line. */
export function useTruckRoute(points: LatLng[], vehicle: Vehicle) {
  return useQuery<TruckRoute | null>({
    queryKey: ['truck-route', points, vehicle],
    queryFn: async () => (await api.post('/road-places/route', { points, ...vehicle })).data.route,
    enabled: points.length > 1,
    // Each question counts against the monthly free limit.
    staleTime: 60 * 60_000,
    gcTime: 60 * 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    // While the point is being moved the old road stays on the map.
    placeholderData: keepPreviousData,
  });
}

export interface FoundPlace {
  label: string;
  at: LatLng;
}

/** An address, a postcode, coordinates or a Google Maps link; coordinates come back alone. */
export function useFindAddress() {
  return useMutation({
    mutationFn: async (text: string): Promise<FoundPlace[]> => {
      const at =
        parseCoords(text) ??
        (/https?:/.test(text) ? (await api.post('/road-places/position', { position: text })).data.at : null);
      if (at) return [{ label: formatCoords({ lat: at[0], lng: at[1] }), at }];
      return (await api.post('/road-places/address', { text })).data.found;
    },
  });
}

/** What people say about a place. */
export interface PlaceFacts {
  kind: SavedParking['kind'];
  fee: boolean | null;
  guarded: boolean;
  note: string;
}

/**
 * Save a place for the whole company. `position` = coordinates or a Google
 * Maps link; the same spot again comes back with `created: false`.
 */
export function useSavePlace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (p: Omit<PlaceFacts, 'note'> & { position: string; name: string; note?: string }) =>
      (await api.post('/road-places/saved', p)).data as { created: boolean; parking: SavedParking },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-parkings'] }),
  });
}

export function useUpdatePlace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...facts }: Partial<PlaceFacts> & { id: string }) =>
      (await api.patch(`/road-places/saved/${id}`, facts)).data as SavedParking,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-parkings'] }),
  });
}
