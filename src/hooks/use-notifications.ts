import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { bumpMyTruck } from '@/hooks/use-my-trucks';

export interface UnreadTripItem {
  truckId: string;
  plate: string;
  totalUnread: number;
  activeTripUnread: number;
  latestMessage: { content: string; senderName: string; createdAt: string } | null;
}

export interface TripUnreadSummary {
  total: number;
  items: UnreadTripItem[];
}

/** Непрочитані повідомлення рейсів, згруповані по траках — GET /messages/unread. */
export function useTripUnread() {
  return useQuery<TripUnreadSummary>({
    queryKey: ['trip-unread'],
    queryFn: async () => {
      const res = await api.get('/messages/unread');
      return res.data;
    },
    staleTime: 10_000,
  });
}

/**
 * Глобально оновлює лічильник непрочитаного рейсів на подію `tripUnreadChanged`
 * (бекенд шле її стейкхолдерам, які не в чаті). Монтується один раз у layout.
 */
export function useTripUnreadSync() {
  const qc = useQueryClient();
  useEffect(() => {
    const socket = getSocket();
    const bump = () => qc.invalidateQueries({ queryKey: ['trip-unread'] });
    // A real message from someone else carries sender + truck (system and
    // read-receipt signals don't): lift that truck in My Trucks.
    const onTripSignal = (sig?: {
      truckId?: string | null;
      senderName?: string;
      /** Server time of the message (newer backends). */
      createdAt?: string;
    }) => {
      bump();
      if (sig?.senderName && sig.truckId) bumpMyTruck(qc, sig.truckId, sig.createdAt);
    };
    socket.on('tripUnreadChanged', onTripSignal);
    // Catch up after any (re)connect — events that arrived while the app was
    // backgrounded / the socket was down are missed, so refetch on reconnect.
    socket.on('connect', bump);
    return () => {
      socket.off('tripUnreadChanged', onTripSignal);
      socket.off('connect', bump);
    };
  }, [qc]);
}
