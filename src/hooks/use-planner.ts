import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

import { stageFields, type TripStage, type TripStatus } from '@/constants/trip-status';
import { useCompanyUsers } from '@/hooks/use-company-users';
import { useConversations } from '@/hooks/use-direct-messages';
import { useTripUnread } from '@/hooks/use-notifications';
import { api } from '@/lib/api';
import type { CalendarData } from '@/lib/planner-calendar';
import type { PlannerPick } from '@/lib/planner-scope';
import type { ShiftedTrip } from '@/lib/shift-trip';
import type { DayPlan, ParkingOption, SavedParking } from '@/lib/day-plan';
import {
  columnForStatus,
  loadedAfterStage,
  type Board,
  type BoardColumn,
  type BoardScope,
  type BoardTruck,
} from '@/lib/planner';

/*
 * The dispatcher planner — same endpoints and rules as is-fleet-frontend
 * (src/hooks/use-planner.ts). Everything lives under ['planner'], which
 * useFleetSync invalidates on `tripUpdated` / `truckChanged`, so the board
 * follows statuses live.
 */
export const plannerBoardKey = (scope: BoardScope) => ['planner', 'board', scope] as const;

export function usePlannerBoard(scope: BoardScope, enabled = true) {
  return useQuery<Board>({
    queryKey: plannerBoardKey(scope),
    queryFn: async () => (await api.get('/planner/board', { params: { scope } })).data,
    enabled,
    // Late flags depend on the clock: refresh now and then even when quiet.
    refetchInterval: 60_000,
  });
}

/** The calendar plan of these trucks; `days` null = to the end of the queue (the server decides). */
const calendarKey = ['planner', 'calendar'] as const;

export function usePlannerCalendar({ scope, managerId }: PlannerPick, from: string, days: number | null) {
  return useQuery<CalendarData>({
    queryKey: [...calendarKey, scope, managerId, from, days],
    queryFn: async () =>
      (
        await api.get('/planner/calendar', {
          params: { scope, from, ...(managerId && { managerId }), ...(days && { days }) },
        })
      ).data,
    placeholderData: (prev) => prev,
  });
}

/** Move a trip by whole days; stops already done keep their dates (the server decides). */
export function useShiftTripDates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { tripId: string; days: number }) =>
      (await api.patch(`/trips/${p.tripId}/shift-dates`, { days: p.days })).data as ShiftedTrip,
    onSuccess: (res) => {
      // On its new dates at once, not after the refetch.
      const moved = new Map(res.stops.map((s) => [s.id, s]));
      qc.setQueriesData<CalendarData>(
        { queryKey: calendarKey },
        (old) =>
          old && {
            ...old,
            trips: old.trips.map((x) =>
              x.id === res.id ? { ...x, stops: x.stops.map((s) => ({ ...s, ...moved.get(s.id) })) } : x,
            ),
          },
      );
    },
    onSettled: () => {
      for (const queryKey of [['planner'], ['trips-by-truck'], ['trips'], ['trip']]) {
        void qc.invalidateQueries({ queryKey });
      }
    },
  });
}

/**
 * New chat messages move the unread summaries (kept live by their own socket
 * syncs); follow them so a card's last message changes too. One refetch per
 * burst of messages. For the board screen.
 */
export function useBoardFollowsMessages() {
  const qc = useQueryClient();
  const { dataUpdatedAt: tripAt } = useTripUnread();
  const { dataUpdatedAt: dmAt } = useConversations();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      void qc.invalidateQueries({ queryKey: ['planner', 'board'] });
    }, 1500);
    return () => clearTimeout(timer);
  }, [tripAt, dmAt, qc]);
}

/**
 * Unread per truck: the live trip's chat, or — no trip — the direct messages
 * with its driver.
 */
export function useBoardUnread() {
  const { data: tripUnread } = useTripUnread();
  const { data: conversations } = useConversations();
  return useMemo(() => {
    const byTruck = new Map((tripUnread?.items ?? []).map((i) => [i.truckId, i.activeTripUnread]));
    const byPeer = new Map((conversations ?? []).map((cv) => [cv.user.id, cv.unreadCount]));
    return (truck: BoardTruck) =>
      truck.trip
        ? (byTruck.get(truck.id) ?? 0)
        : truck.driver
          ? (byPeer.get(truck.driver.id) ?? 0)
          : 0;
  }, [tripUnread, conversations]);
}

/** Managers and team leads a truck can belong to. */
export function useAssignableManagers() {
  const query = useCompanyUsers();
  const managers = useMemo(
    () => (query.data ?? []).filter((u) => u.role === 'MANAGER' || u.role === 'TEAMLEAD'),
    [query.data],
  );
  return { managers, isLoading: query.isLoading };
}

/** What a change of a truck or its trip makes stale outside the planner. */
const TRUCK_KEYS = [['planner'], ['trucks-my'], ['trucks-all'], ['truck'], ['trips-by-truck'], ['trips-all'], ['trip']];

/**
 * A change of the board that shows at once and comes back if the server says
 * no; the board refetches after either way.
 */
function useBoardPatch<V>(
  scope: BoardScope,
  request: (vars: V) => Promise<unknown>,
  patch: (truck: BoardTruck, vars: V) => BoardTruck,
  stale: string[][] = TRUCK_KEYS,
) {
  const qc = useQueryClient();
  const key = plannerBoardKey(scope);
  return useMutation({
    mutationFn: request,
    onMutate: async (vars: V) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Board>(key);
      qc.setQueryData<Board>(key, (old) => old && { ...old, trucks: old.trucks.map((x) => patch(x, vars)) });
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(key, ctx.prev);
    },
    onSettled: () => {
      for (const queryKey of stale) void qc.invalidateQueries({ queryKey });
    },
  });
}

/** The current trip's status, set by the manager (PATCH /trips/:id/status). */
export function useBoardStatusMove(scope: BoardScope) {
  return useBoardPatch(
    scope,
    ({ tripId, stage }: { truckId: string; tripId: string; stage: TripStage }) =>
      api.patch(`/trips/${tripId}/status`, stageFields(stage)),
    (truck, { truckId, stage }) => {
      if (truck.id !== truckId || !truck.trip) return truck;
      const { status } = stageFields(stage);
      const loaded = loadedAfterStage(stage, truck.trip.loaded);
      return { ...truck, column: columnForStatus(status, loaded), trip: { ...truck.trip, status, loaded } };
    },
  );
}

/** Put a truck in / take it out of the "Запланована" column by hand. */
export function useSetScheduled(scope: BoardScope) {
  return useBoardPatch(
    scope,
    (p: { truckId: string; date: string; scheduled: boolean }) => api.put('/planner/scheduled', p),
    (truck, { truckId, scheduled }) => (truck.id === truckId ? { ...truck, scheduled } : truck),
    [['planner']],
  );
}

/** My own order of a column's cards, top first; an empty list = automatic again. */
export function useSetCardOrder(scope: BoardScope) {
  return useBoardPatch(
    scope,
    (p: { column: BoardColumn; truckIds: string[] }) => api.put('/planner/card-order', p),
    (truck, { column, truckIds }) => {
      const position = truckIds.indexOf(truck.id);
      if (position >= 0) return { ...truck, pin: { column, position } };
      return truckIds.length === 0 && truck.pin?.column === column ? { ...truck, pin: null } : truck;
    },
    [['planner']],
  );
}

/** Mark a truck under repair / back in work (Truck.status, trips untouched). */
export function useSetRepair(scope: BoardScope) {
  return useBoardPatch(
    scope,
    (p: { truckId: string; repair: boolean }) =>
      api.patch(`/trucks/${p.truckId}`, { status: p.repair ? 'REPAIR' : 'AVAILABLE' }),
    (truck, { truckId, repair }) => (truck.id === truckId ? { ...truck, repair } : truck),
  );
}

/** Hand a truck (with its open trips) to another manager. */
export function useHandOver(scope: BoardScope) {
  return useBoardPatch(
    scope,
    ({ truckId, manager }: { truckId: string; manager: { id: string; firstName: string; lastName: string | null } }) =>
      api.patch(`/trucks/${truckId}`, { managerId: manager.id }),
    (truck, { truckId, manager }) =>
      truck.id === truckId
        ? { ...truck, manager: { id: manager.id, firstName: manager.firstName, lastName: manager.lastName } }
        : truck,
  );
}

export interface TripHistory {
  createdAt: string;
  events: {
    from: TripStatus | null;
    to: TripStatus;
    /** With ON_SITE: at the unloading place. */
    atUnloading?: boolean;
    at: string;
    actorName: string | null;
    actorRole: string | null;
  }[];
}

/** A trip's status history (the status rail). Refreshes with the board. */
export function useTripHistory(tripId: string | null | undefined) {
  return useQuery<TripHistory>({
    queryKey: ['planner', 'history', tripId],
    queryFn: async () => (await api.get(`/planner/trips/${tripId}/history`)).data,
    enabled: !!tripId,
  });
}

// ─── Day plan ───────────────────────────────────────────────────────────

const planKey = (truckId: string, date: string) => ['day-plan', truckId, date] as const;

/** The plan of one truck for one day (null = none yet). */
export function useDayPlan(truckId: string, date: string) {
  return useQuery<DayPlan | null>({
    queryKey: planKey(truckId, date),
    queryFn: async () => {
      const res = await api.get('/planner/day-plan', { params: { truckId, date } });
      return (res.data || null) as DayPlan | null;
    },
    enabled: !!truckId && !!date,
  });
}

export interface SaveDayPlanPayload {
  truckId: string;
  date: string;
  parkingName: string | null;
  parkingAddress: string | null;
  parkingCoords: string | null;
  parkingGuarded: boolean;
  moreParkings: ParkingOption[];
  pauseHours: number | null;
  arrivalTime: string | null;
  arrivalStopId: string | null;
  ref: string | null;
  info: string | null;
  alarmAt: string | null;
}

export function useSaveDayPlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: SaveDayPlanPayload) => (await api.put('/planner/day-plan', payload)).data as DayPlan,
    onSuccess: (plan) => {
      qc.setQueryData(planKey(plan.truckId, plan.date), plan);
      void qc.invalidateQueries({ queryKey: calendarKey }); // "чернетка" on its day
    },
  });
}

/** Throw away a day's unsent plan. */
export function useDeleteDayPlanDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { truckId: string; date: string }) => api.delete('/planner/day-plan', { params: p }),
    onSuccess: (_res, p) => {
      qc.setQueryData(planKey(p.truckId, p.date), null);
      qc.setQueriesData<CalendarData>(
        { queryKey: calendarKey },
        (old) => old && { ...old, plans: old.plans.filter((x) => x.truckId !== p.truckId || x.date !== p.date || x.sent) },
      );
      void qc.invalidateQueries({ queryKey: calendarKey });
    },
  });
}

/** After the message went out: marks the plan sent and sets the driver's alarm. */
export function useMarkDayPlanSent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      ...alarm
    }: {
      id: string;
      /** "YYYY-MM-DDTHH:mm" on the driver's clock; null = no alarm. */
      alarmTime: string | null;
      alarmTitle: string;
      alarmNote?: string;
    }) => (await api.patch(`/planner/day-plan/${id}/sent`, alarm)).data as DayPlan,
    onSuccess: (plan) => {
      qc.setQueryData(planKey(plan.truckId, plan.date), plan);
      void qc.invalidateQueries({ queryKey: ['planner'] });
      void qc.invalidateQueries({ queryKey: ['alarms-by-truck'] });
    },
  });
}

export function useSavedParkings() {
  return useQuery<SavedParking[]>({
    queryKey: ['saved-parkings'],
    queryFn: async () => (await api.get('/planner/parkings')).data,
    staleTime: 5 * 60_000,
  });
}

export function useSaveParking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { name: string; address: string | null; coords: string | null; guarded: boolean }) =>
      (await api.post('/planner/parkings', p)).data as SavedParking,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['saved-parkings'] }),
  });
}

/** Out of the shared list; only for the company that added it (the server checks). */
export function useDeleteParking() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => (await api.delete(`/planner/parkings/${id}`)).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['saved-parkings'] }),
  });
}

const memoKey = (truckId: string, date: string) => ['truck-memo', truckId, date] as const;

/** My private note about a truck for a day ("" = none). */
export function useTruckMemo(truckId: string, date: string) {
  return useQuery<string>({
    queryKey: memoKey(truckId, date),
    queryFn: async () => (await api.get('/planner/truck-memo', { params: { truckId, date } })).data.content,
  });
}

/**
 * Write that note; empty text removes it. Saves run one after another, so an
 * earlier text never lands over a later one.
 */
export function useSaveTruckMemo(truckId: string, date: string) {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: `truck-memo:${truckId}:${date}` },
    mutationFn: (content: string) => api.put('/planner/truck-memo', { truckId, date, content }),
    // At once: coming back to the day mid-save must not show the old text.
    onMutate: async (content) => {
      await qc.cancelQueries({ queryKey: memoKey(truckId, date) });
      qc.setQueryData(memoKey(truckId, date), content.trim() ? content : '');
    },
    onError: () => void qc.invalidateQueries({ queryKey: memoKey(truckId, date) }),
    onSettled: () => void qc.invalidateQueries({ queryKey: calendarKey }),
  });
}
