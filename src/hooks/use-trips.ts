import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { stageFields, type TripStage, type TripStatus } from '@/constants/trip-status';
import { api } from '@/lib/api';
import { StopType, Trip } from '@/lib/types';

export interface StopFormData {
  type: StopType;
  order: number;
  name?: string;
  address?: string;
  ref?: string;
  coords?: string;
  windowDate?: string; // "YYYY-MM-DD"
  windowStart?: string; // "HH:mm"
  windowEnd?: string; // "HH:mm"
  windowEndDate?: string; // "YYYY-MM-DD", overnight windows
}

export interface CreateTripPayload {
  title: string;
  driverId: string;
  truckId: string;
  notes?: string;
  conditions?: string[];
  orderNumber?: string;
  stops: StopFormData[];
  /** "Fill from order": same key again returns the trip already created. */
  importKey?: string;
}

/** Усі рейси компанії (GET /trips) — для загального екрана «Рейси». */
export function useTrips() {
  return useQuery<Trip[]>({
    queryKey: ['trips-all'],
    queryFn: async () => {
      const res = await api.get('/trips');
      return res.data;
    },
  });
}

/** All trips of a truck (newest first) — GET /trips/truck/:truckId. */
export function useTripsByTruck(truckId: string | null | undefined) {
  return useQuery<Trip[]>({
    queryKey: ['trips-by-truck', truckId],
    queryFn: async () => {
      const res = await api.get(`/trips/truck/${truckId}`);
      return res.data;
    },
    enabled: !!truckId,
  });
}

export function useCreateTrip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: CreateTripPayload) => {
      const res = await api.post('/trips', data);
      return res.data as Trip;
    },
    onSuccess: (trip) => {
      qc.invalidateQueries({ queryKey: ['trips-by-truck', trip.truck?.id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      // The trip's documents disappear with it — drop their cache too, or
      // the Documents tab keeps listing files of a trip that is gone.
      qc.invalidateQueries({ queryKey: ['documents'] });
    },
  });
}

/** Edit an existing trip's stops / notes / order number — PATCH /trips/:id/info. */
export function useUpdateTripInfo(truckId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      title,
      notes,
      conditions,
      orderNumber,
      stops,
    }: {
      id: string;
      title?: string | null;
      notes?: string | null;
      conditions?: string[];
      orderNumber?: string | null;
      stops: StopFormData[];
    }) => {
      const res = await api.patch(`/trips/${id}/info`, { title, notes, conditions, orderNumber, stops });
      return res.data as Trip;
    },
    onSuccess: (trip) => {
      qc.invalidateQueries({ queryKey: ['trips-by-truck', truckId] });
      qc.invalidateQueries({ queryKey: ['trip', trip.id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
    },
  });
}

/** Override the trip status (manager) — PATCH /trips/:id/status. */
export function useUpdateTripStatus(truckId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, stage }: { id: string; stage: TripStage }) => {
      const res = await api.patch(`/trips/${id}/status`, stageFields(stage));
      return res.data as Trip;
    },
    onSuccess: (trip) => {
      qc.invalidateQueries({ queryKey: ['trips-by-truck', truckId] });
      qc.invalidateQueries({ queryKey: ['trip', trip.id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      // The trip's documents disappear with it — drop their cache too, or
      // the Documents tab keeps listing files of a trip that is gone.
      qc.invalidateQueries({ queryKey: ['documents'] });
    },
  });
}

/**
 * Hides a trip — DELETE /trips/:id.
 *
 * The backend soft-deletes: the row and its transport record survive, the
 * trip simply stops appearing anywhere. Refused unless the caller is the
 * truck's current manager, a teamlead or an admin.
 */
export function useDeleteTrip(truckId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.delete(`/trips/${id}`);
      return id;
    },
    onSuccess: () => {
      if (truckId) qc.invalidateQueries({ queryKey: ['trips-by-truck', truckId] });
      // 'trips-all' feeds the company-wide Trips screen, which deletes too.
      qc.invalidateQueries({ queryKey: ['trips-all'] });
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      // The trip's documents disappear with it — drop their cache too, or
      // the Documents tab keeps listing files of a trip that is gone.
      qc.invalidateQueries({ queryKey: ['documents'] });
    },
  });
}

/** "Restore trip" — POST /trips/:id/restore (same rights as deleting). */
export function useRestoreTrip(truckId?: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await api.post(`/trips/${id}/restore`);
      return id;
    },
    onSuccess: (id) => {
      if (truckId) qc.invalidateQueries({ queryKey: ['trips-by-truck', truckId] });
      qc.invalidateQueries({ queryKey: ['trips-by-truck'] });
      qc.invalidateQueries({ queryKey: ['trips-all'] });
      qc.invalidateQueries({ queryKey: ['trips'] });
      qc.invalidateQueries({ queryKey: ['trip', id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
    },
  });
}

/** Reassign the trip's driver — PATCH /trips/:id/assign. */
export function useReassignTrip(truckId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, driverId }: { id: string; driverId: string }) => {
      const res = await api.patch(`/trips/${id}/assign`, { driverId });
      return res.data as Trip;
    },
    onSuccess: (trip) => {
      qc.invalidateQueries({ queryKey: ['trips-by-truck', truckId] });
      qc.invalidateQueries({ queryKey: ['trip', trip.id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
    },
  });
}

/** 409-тіло, яке бекенд віддає, коли цільова машина вже в рейсі. */
export interface TargetTruckBusy {
  code: 'TARGET_TRUCK_BUSY';
  message: string;
  trip: {
    id: string;
    title: string;
    orderNumber: string | null;
    status: TripStatus;
    atUnloading?: boolean;
    driverName: string;
  };
}

export type TruckConflictStrategy = 'SWAP' | 'COMPLETE_OTHER' | 'REASSIGN';

/**
 * Перепризначення рейсу на іншу машину — PATCH /trips/:id/truck. Водій їде
 * разом з машиною, менеджер лишається той самий. Без `onConflict` сервер
 * відмовляє з 409, якщо цільова машина вже виконує рейс.
 */
export function useAssignTruck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      targetTruckId,
      onConflict,
      reassignToTruckId,
    }: {
      id: string;
      targetTruckId: string;
      onConflict?: TruckConflictStrategy;
      /** Третя машина для зустрічного рейсу — лише з onConflict = REASSIGN. */
      reassignToTruckId?: string;
    }) => {
      const res = await api.patch(`/trips/${id}/truck`, {
        truckId: targetTruckId,
        ...(onConflict ? { onConflict } : {}),
        ...(onConflict === 'REASSIGN' && reassignToTruckId ? { reassignToTruckId } : {}),
      });
      return res.data as Trip;
    },
    onSuccess: (trip) => {
      // Рейс залишає одну машину й сідає на іншу — застарілі обидві сторони.
      qc.invalidateQueries({ queryKey: ['trips-by-truck'] });
      qc.invalidateQueries({ queryKey: ['trips-all'] });
      qc.invalidateQueries({ queryKey: ['trip', trip.id] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      qc.invalidateQueries({ queryKey: ['trucks-all'] });
      qc.invalidateQueries({ queryKey: ['truck', trip.truck?.id] });
      qc.invalidateQueries({ queryKey: ['trip-messages', trip.id] });
      qc.invalidateQueries({ queryKey: ['trip-unread'] });
    },
  });
}
