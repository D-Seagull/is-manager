import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Alert } from 'react-native';

import { api } from '@/lib/api';
import {
  DEFAULT_VEHICLE,
  type MapNotes,
  type RouteNote,
  type TruckPosition,
  type Vehicle,
} from '@/lib/road-places';

type Save =
  | { kind: 'route'; value: RouteNote }
  | { kind: 'vehicle'; value: Vehicle }
  | { kind: 'position'; value: TruckPosition | null };

function put(truck: string, trip: string, { kind, value }: Save) {
  const body =
    kind === 'route'
      ? { trip, ...value }
      : { truck, ...(kind === 'position' ? (value ?? { at: null }) : value) };
  return api.put(`/road-places/map-notes/${kind}`, body);
}

/**
 * What the dispatcher set by hand on the map: the trip's route, the truck's
 * position and sizes. On the server, so that the phone shows the same.
 */
export function useMapNotes({
  truck,
  trip,
  enabled = true,
}: {
  /** 'free' = a route without a truck. */
  truck: string;
  /** The same as `truck` without a trip. */
  trip: string;
  enabled?: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const queryKey = ['map-notes', truck, trip];

  const { data, isPending } = useQuery<MapNotes>({
    queryKey,
    queryFn: async () => (await api.get('/road-places/map-notes', { params: { truck, trip } })).data,
    enabled,
    retry: 1,
  });

  const mutationKey = ['map-notes', truck];
  const { mutate } = useMutation({
    mutationKey,
    // One after another: the last change has to win.
    scope: { id: `map-notes:${truck}:${trip}` },
    mutationFn: (save: Save) => put(truck, trip, save),
    onMutate: async (save) => {
      // First: a stopped refetch puts back what was there when it started.
      await queryClient.cancelQueries({ queryKey: ['map-notes', truck] });
      queryClient.setQueryData<MapNotes>(queryKey, (old) => ({
        route: null,
        vehicle: null,
        position: null,
        ...old,
        [save.kind]: save.value,
      }));
      // Sizes and position belong to the truck, whichever trip is open.
      if (save.kind !== 'route') {
        queryClient.setQueriesData<MapNotes>({ queryKey: ['map-notes', truck] }, (old) =>
          old ? { ...old, [save.kind]: save.value } : old,
        );
      }
    },
    onError: () => Alert.alert(t('planner.parkingMap.notSaved')),
    // After the last one: a refetch in between could bring an older state.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey }) === 1) void queryClient.invalidateQueries({ queryKey: mutationKey });
    },
  });

  return {
    loading: enabled && isPending,
    route: data?.route ?? NO_ROUTE,
    vehicle: data?.vehicle ?? DEFAULT_VEHICLE,
    position: data?.position ?? null,
    saveRoute: (value: RouteNote) => mutate({ kind: 'route', value }),
    saveVehicle: (value: Vehicle) => mutate({ kind: 'vehicle', value }),
    savePosition: (value: TruckPosition | null) => mutate({ kind: 'position', value }),
  };
}

const NO_ROUTE: RouteNote = { vias: [] };

/** The keys of a trip's notes; pass what the trip's route is built from. */
export function mapNoteKeys(truckId: string | null, stops: { tripId: string }[]) {
  const truck = truckId ?? 'free';
  return { truck, trip: stops[0]?.tripId ?? truck };
}
