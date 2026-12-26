import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { getSocket } from '@/lib/socket';
import { useAuthStore } from '@/store/auth';

/**
 * Global live sync for fleet data. The backend auto-joins the socket to the
 * `company-${companyId}` room on connect, so we receive these company-wide
 * events regardless of which screen is open — invalidate the affected caches
 * so trip statuses, truck assignments and user statuses update everywhere
 * immediately, without a reload.
 */
export function useFleetSync() {
  const qc = useQueryClient();
  const token = useAuthStore((s) => s.token);

  useEffect(() => {
    if (!token) return;
    const socket = getSocket(token);

    const onTripUpdated = (p: { tripId: string }) => {
      qc.invalidateQueries({ queryKey: ['trip', p.tripId] });
      qc.invalidateQueries({ queryKey: ['planner'] });
      qc.invalidateQueries({ queryKey: ['trips-by-truck'] });
      qc.invalidateQueries({ queryKey: ['trips-all'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      qc.invalidateQueries({ queryKey: ['trucks-all'] });
      qc.invalidateQueries({ queryKey: ['truck'] });
      // Зміна водія/менеджера архівує стару сесію — оновити банер архіву.
      qc.invalidateQueries({ queryKey: ['trip-chat-archive'] });
    };
    const onTruckChanged = () => {
      qc.invalidateQueries({ queryKey: ['planner'] });
      // Обмін машинами між менеджерами міняє і те, чий це рейс у панелі, і
      // право писати в його чат — тож сам рейс теж перечитуємо, інакше екран
      // лишається з правами, які вже неактуальні, до перезаходу.
      qc.invalidateQueries({ queryKey: ['trip'] });
      qc.invalidateQueries({ queryKey: ['trucks-my'] });
      qc.invalidateQueries({ queryKey: ['trucks-all'] });
      qc.invalidateQueries({ queryKey: ['truck'] });
      qc.invalidateQueries({ queryKey: ['trips-by-truck'] });
      qc.invalidateQueries({ queryKey: ['company-users'] });
    };
    // Опція статусу (ONLINE/BUSY/SLEEP/…) обробляється окремо в useUserStatusSync —
    // прямим патчем кешу, тож тут `userStatusChanged` не слухаємо (уникаємо refetch).

    socket.on('tripUpdated', onTripUpdated);
    socket.on('truckChanged', onTruckChanged);
    return () => {
      socket.off('tripUpdated', onTripUpdated);
      socket.off('truckChanged', onTruckChanged);
    };
  }, [qc, token]);
}
