import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { TripStatus } from '@/constants/trip-status';
import { api } from '@/lib/api';
import { idleTruckIdForDriver, withLastMessageAt } from '@/lib/my-trucks-order';
import { UserStatus } from '@/lib/auth-api';
import { withTruckStatus } from '@/lib/truck-status';
import { TruckNote, TruckStatus } from '@/lib/types';

export interface MyTruckDriver {
  id: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  avatar?: string | null;
  status?: UserStatus | null;
  statusUntil?: string | null;
}

export interface MyTruck {
  id: string;
  plate: string;
  status: TruckStatus;
  currentDriver: MyTruckDriver | null;
  managerId?: string | null;
  manager?: { id: string; firstName: string; lastName: string | null } | null;
  /** Active (non-DELIVERED) trip, if any — only returned by /trucks/my. */
  trips?: { id: string; status: TripStatus; atUnloading?: boolean; orderNumber?: string | null }[];
  truckNotes?: { content: string; createdAt: string }[];
  /** Newest chat message/file I can read (/trucks/my only); null = none. */
  lastMessageAt?: string | null;
}

/**
 * A new chat message for this truck: lift it to the top of My Trucks (the
 * list is ordered by `lastMessageAt`). No truck id known → refetch instead.
 */
export function bumpMyTruck(
  qc: QueryClient,
  truckId: string | null | undefined,
  at?: string | null,
) {
  if (!truckId) {
    void qc.invalidateQueries({ queryKey: ['trucks-my'] });
    return;
  }
  qc.setQueryData<MyTruck[]>(['trucks-my'], (prev) =>
    withLastMessageAt(prev, truckId, at || new Date().toISOString()),
  );
  // Safety net: a few seconds later the server's order replaces the local
  // guess (one refetch for a burst of messages).
  if (reconcileTimer) clearTimeout(reconcileTimer);
  reconcileTimer = setTimeout(() => {
    reconcileTimer = null;
    void qc.invalidateQueries({ queryKey: ['trucks-my'] });
  }, RECONCILE_MS);
}
/** A DM with a driver lifts their truck when it has no trip (its chat is that DM). */
export function bumpMyTruckByDriver(
  qc: QueryClient,
  driverId: string | null | undefined,
  at?: string | null,
) {
  const truckId = idleTruckIdForDriver(qc.getQueryData<MyTruck[]>(['trucks-my']), driverId);
  if (truckId) bumpMyTruck(qc, truckId, at);
}
const RECONCILE_MS = 4000;
let reconcileTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Trucks assigned to the current user (GET /trucks/my). A MANAGER always has
 * this panel; a TEAMLEAD only when they actually own trucks — so on the home
 * screen we gate the "My trucks" surface on `data.length > 0` for teamleads,
 * mirroring the web. Pass `enabled: false` to skip the request where the flag
 * isn't needed (a plain manager always shows the panel regardless).
 */
export function useMyTrucks(enabled = true) {
  return useQuery<MyTruck[]>({
    queryKey: ['trucks-my'],
    queryFn: async () => {
      const res = await api.get('/trucks/my');
      return res.data;
    },
    enabled,
  });
}

/**
 * Усі активні вантажівки компанії (GET /trucks). На відміну від /trucks/my не
 * повертає активний рейс (`trips`), тож картка показує власний статус траку —
 * як у вебі (`(app)/trucks`).
 */
export function useTrucks() {
  return useQuery<MyTruck[]>({
    queryKey: ['trucks-all'],
    queryFn: async () => {
      const res = await api.get('/trucks');
      return res.data;
    },
  });
}

/**
 * Один трак компанії по id (GET /trucks/:id). Працює для будь-якого трака
 * компанії (не лише «моїх») і повертає currentDriver + manager + активний рейс —
 * тому екран деталі траку бере дані звідси, а не з /trucks/my.
 */
export function useTruck(truckId: string | null | undefined) {
  return useQuery<MyTruck>({
    queryKey: ['truck', truckId],
    queryFn: async () => {
      const res = await api.get(`/trucks/${truckId}`);
      return res.data;
    },
    enabled: !!truckId,
  });
}

// ─── Truck update + notes (Info tab) ────────────────────────────────────────

export function useUpdateTruck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string;
      data: { currentDriverId?: string | null; managerId?: string | null; status?: TruckStatus };
    }) => {
      const res = await api.patch(`/trucks/${id}`, data);
      return res.data;
    },
    // Status change shows at once in the lists and the truck screen; rolled
    // back if the server refuses. Other fields wait for the refetch.
    onMutate: async ({ id, data }) => {
      const status = data.status;
      if (!status) return undefined;
      const keys = [['trucks-all'], ['trucks-my'], ['truck', id]] as const;
      await Promise.all(keys.map((queryKey) => qc.cancelQueries({ queryKey })));
      const prev = {
        all: qc.getQueryData<MyTruck[]>(['trucks-all']),
        my: qc.getQueryData<MyTruck[]>(['trucks-my']),
        one: qc.getQueryData<MyTruck>(['truck', id]),
      };
      qc.setQueryData<MyTruck[]>(['trucks-all'], (old) => withTruckStatus(old, id, status));
      qc.setQueryData<MyTruck[]>(['trucks-my'], (old) => withTruckStatus(old, id, status));
      qc.setQueryData<MyTruck>(['truck', id], (old) => (old ? { ...old, status } : old));
      return prev;
    },
    onError: (_e, { id }, prev) => {
      if (!prev) return;
      qc.setQueryData(['trucks-all'], prev.all);
      qc.setQueryData(['trucks-my'], prev.my);
      qc.setQueryData(['truck', id], prev.one);
    },
    onSettled: (_d, _e, { id }) => {
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      qc.invalidateQueries({ queryKey: ['trucks-all'] });
      qc.invalidateQueries({ queryKey: ['truck', id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
    },
  });
}

export function useTruckNotes(truckId: string | null | undefined) {
  return useQuery<TruckNote[]>({
    queryKey: ['truck-notes', truckId],
    queryFn: async () => {
      const res = await api.get(`/trucks/${truckId}/notes`);
      return res.data;
    },
    enabled: !!truckId,
  });
}

export function useActivateTruck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const res = await api.patch(`/trucks/${id}/activate`);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['trucks-all'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
    },
  });
}

export function useCreateTruck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { plate: string; currentDriverId?: string }) => {
      const res = await api.post('/trucks', data);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['trucks-all'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
    },
  });
}

export function useCreateTruckNote(truckId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (content: string) => {
      const res = await api.post(`/trucks/${truckId}/notes`, { content });
      return res.data as TruckNote;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['truck-notes', truckId] }),
  });
}

export function useDeleteTruckNote(truckId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (noteId: string) => {
      await api.delete(`/trucks/notes/${noteId}`);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['truck-notes', truckId] }),
  });
}
