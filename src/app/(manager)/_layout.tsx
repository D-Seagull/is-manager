import { useEffect } from 'react';
import { Redirect, Stack } from 'expo-router';

import { PushNoticeOverlay } from '@/components/push-notice-overlay';
import { TripStatusBanner } from '@/components/trip-status-banner';
import { useBugReportsSocketSync, useOnlineUsersSocketSync } from '@/hooks/use-admin';
import { useAppSettingsSocketSync } from '@/hooks/use-app-settings';
import { useAppStatePresence } from '@/hooks/use-app-state-presence';
import { useAutoOnline } from '@/hooks/use-auto-online';
import { startOutboxRunner } from '@/lib/outbox';
import { useChatAlerts } from '@/hooks/use-chat-alerts';
import { useChatReadTray } from '@/hooks/use-chat-read-tray';
import { useDmUnreadSync } from '@/hooks/use-direct-messages';
import { useGroupUnreadSync } from '@/hooks/use-groups';
import { useFleetSync } from '@/hooks/use-fleet-sync';
import { useTripUnreadSync } from '@/hooks/use-notifications';
import { usePresenceSync } from '@/hooks/use-presence';
import { usePushNotifications } from '@/hooks/use-push-notifications';
import { useSyncPushLanguage } from '@/hooks/use-sync-push-language';
import { useUserStatusSync } from '@/hooks/use-user-status-sync';
import { useAuthStore } from '@/store/auth';

export default function ManagerLayout() {
  const token = useAuthStore((s) => s.token);
  const isHydrated = useAuthStore((s) => s.isHydrated);

  // Global live sync — always active while authenticated so statuses, unread
  // badges and presence update everywhere instantly (no reload).
  useDmUnreadSync();
  useGroupUnreadSync();
  useChatAlerts();
  // Chat read on the web / another device → its banners leave the tray.
  useChatReadTray();
  // Offline outbox: re-send queued chat messages when the connection is back.
  useEffect(() => startOutboxRunner(), []);
  usePresenceSync();
  useUserStatusSync();
  // Lift a desk-set AWAY back to ONLINE while this app is in use.
  useAutoOnline();
  useFleetSync();
  useAppStatePresence();
  useTripUnreadSync();
  usePushNotifications();
  useSyncPushLanguage();
  // Admin-only: keep the triage feed + menu NEW badge live (no-op for others).
  useBugReportsSocketSync();
  // Admin-only: keep the dashboard's online-now list live (no-op for others).
  useOnlineUsersSocketSync();
  // The ADMIN's logo theme (standard / Christmas) switches live.
  useAppSettingsSocketSync();

  // Bounce to login once we know there's no session.
  if (isHydrated && !token) {
    return <Redirect href="/(auth)/login" />;
  }

  // Hub-and-spoke: `index` is the full-screen Menu; every section is pushed
  // over it and returns via the ☰ button (SectionHeader) or the back gesture.
  return (
    <>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="admin/index" />
        <Stack.Screen name="admin/online" />
        <Stack.Screen name="admin/companies" />
        <Stack.Screen name="admin/company/[id]" />
        <Stack.Screen name="admin/bug-reports" />
        <Stack.Screen name="admin/app-settings" />
        <Stack.Screen name="chat" />
        <Stack.Screen name="trips" />
        <Stack.Screen name="trucks" />
        <Stack.Screen name="my-trucks" />
        <Stack.Screen name="drivers" />
        <Stack.Screen name="managers" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="account" />
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="dm/[userId]" />
        <Stack.Screen name="group/[groupId]" />
        <Stack.Screen name="truck/[truckId]" />
        <Stack.Screen name="planner/index" />
        <Stack.Screen name="planner/[truckId]" />
      </Stack>
      <PushNoticeOverlay />
      <TripStatusBanner />
    </>
  );
}
