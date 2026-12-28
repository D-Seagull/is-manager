import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { api } from '@/lib/api';
import type { LatLng } from '@/lib/road-places';

/** AUTO = the phone answers by itself, DRIVER = the driver is asked to send it. */
export type AskWay = 'AUTO' | 'DRIVER';

export interface DriverLocation {
  driver: { id: string; name: string } | null;
  /** What their phone allows; null = their app can't send a position yet. */
  allowed: 'ALWAYS' | 'IN_USE' | 'DENIED' | null;
  /** On holiday: not asked. */
  away: boolean;
  position: { at: LatLng; time: number; accuracy: number | null; source: string | null } | null;
}

/** The phone answers in seconds or not at all; a driver needs time to stop. */
const WAIT_MS: Record<AskWay, number> = { AUTO: 30_000, DRIVER: 10 * 60_000 };

export type AskState =
  | { is: 'waiting'; way: AskWay }
  | { is: 'got' }
  /** Nothing came: the driver can be asked instead. */
  | { is: 'silent'; way: AskWay }
  /** Can't be asked: see `allowed`, `away` and `driver`. */
  | { is: 'no' }
  | { is: 'failed' };

type Asked = { way: AskWay; since: number | null };

/**
 * Where the truck's driver is: asked only when somebody wants to know. A new
 * position becomes the truck's one on the map (the server puts it there).
 */
export function useDriverLocation(truckId: string | null) {
  const queryClient = useQueryClient();
  const queryKey = ['driver-location', truckId];
  /** `since` = the position known before: another one is the answer. */
  const [asked, setAsked] = useState<Asked | null>(null);
  const [state, setState] = useState<AskState | null>(null);
  const waiting = state?.is === 'waiting';

  const { data } = useQuery<DriverLocation>({
    queryKey,
    queryFn: async () => (await api.get(`/driver-location/trucks/${truckId}`)).data,
    enabled: !!truckId,
    // An older server has no such thing: no button then.
    retry: false,
    refetchInterval: waiting ? (asked?.way === 'AUTO' ? 2_000 : 6_000) : false,
  });

  const time = data?.position?.time ?? null;
  const came = waiting && !!asked && time !== null && time !== asked.since;
  if (came) setState({ is: 'got' });

  // The map's own copy of the truck's position is older than this one.
  useEffect(() => {
    if (time) void queryClient.invalidateQueries({ queryKey: ['map-notes', truckId] });
  }, [time, truckId, queryClient]);

  useEffect(() => {
    if (!waiting || !asked) return;
    const timer = setTimeout(() => setState({ is: 'silent', way: asked.way }), WAIT_MS[asked.way]);
    return () => clearTimeout(timer);
  }, [waiting, asked]);

  const { mutate, isPending } = useMutation({
    mutationFn: async (way: AskWay) =>
      (await api.post<DriverLocation & { asked: boolean }>(`/driver-location/trucks/${truckId}/ask`, { way })).data,
    onSuccess: ({ asked: sent, ...fresh }, way) => {
      queryClient.setQueryData<DriverLocation>(queryKey, fresh);
      setAsked({ way, since: fresh.position?.time ?? null });
      // Somebody else has just asked: that answer will do.
      const isNew = !!fresh.position && Date.now() - fresh.position.time < 60_000;
      setState(!sent ? { is: 'no' } : isNew ? { is: 'got' } : { is: 'waiting', way });
    },
    onError: () => setState({ is: 'failed' }),
  });

  return {
    data,
    state,
    busy: isPending || (waiting && asked?.way === 'AUTO'),
    ask: (way: AskWay) => {
      if (!isPending) mutate(way);
    },
    close: () => setState(null),
  };
}
