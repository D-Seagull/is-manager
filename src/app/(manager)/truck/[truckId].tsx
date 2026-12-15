import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardPaddingView } from '@/components/keyboard-padding-view';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AlarmTab } from '@/components/alarm-tab';
import { DocumentsTab } from '@/components/documents-tab';
import { NotificationsBell } from '@/components/notifications-bell';
import { InfoTab } from '@/components/info-tab';
import { ScreenPlaceholder } from '@/components/screen-placeholder';
import { TripChat } from '@/components/trip-chat';
import { NoTripDm } from '@/components/no-trip-dm';
import { useTripsByTruck } from '@/hooks/use-trips';
import { lastFinishedTrip, noTripDmPeer } from '@/lib/no-trip';
import { useUser } from '@/store/auth';
import { TripForm } from '@/components/trip-form';
import { TripsTab } from '@/components/trips-tab';
import { Colors, Spacing } from '@/constants/theme';
import { useBackToSection } from '@/hooks/use-back-to-parent';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTruck } from '@/hooks/use-my-trucks';
import { useTripUnread } from '@/hooks/use-notifications';
import { fullName } from '@/lib/format';
import { useLastSeenText } from '@/components/last-seen';

type Tab = 'chat' | 'trips' | 'documents' | 'alarm' | 'info';

const TABS: { key: Tab; labelKey: string; fallback: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'chat', labelKey: 'truck.tabs.chat', fallback: 'Чат', icon: 'chatbubbles-outline' },
  { key: 'trips', labelKey: 'truck.tabs.trips', fallback: 'Рейси', icon: 'map-outline' },
  { key: 'documents', labelKey: 'truck.tabs.documents', fallback: 'Документи', icon: 'document-text-outline' },
  { key: 'alarm', labelKey: 'truck.tabs.alarm', fallback: 'Будильник', icon: 'alarm-outline' },
  { key: 'info', labelKey: 'truck.tabs.info', fallback: 'Інфо', icon: 'information-circle-outline' },
];

export default function TruckDetailScreen() {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const { truckId, plate, tab: tabParam, messageId } = useLocalSearchParams<{
    truckId: string;
    plate?: string;
    tab?: string;
    messageId?: string;
  }>();

  const [tab, setTab] = useState<Tab>(
    TABS.some((x) => x.key === tabParam) ? (tabParam as Tab) : 'chat',
  );

  // Трак тягнемо по id (GET /trucks/:id) — працює для будь-якого трака компанії
  // (не лише «моїх») і повертає manager + активний рейс.
  const { data: truck, isLoading: truckLoading } = useTruck(truckId);
  const activeTripId = truck?.trips?.[0]?.id ?? null;
  const driverName = fullName(truck?.currentDriver);
  // "останній вхід 12:30" after 15+ min out of the app (null otherwise).
  const lastSeen = useLastSeenText(truck?.currentDriver);

  // Unread trip-chat marker for the Chat tab.
  const { data: tripUnread } = useTripUnread();
  const chatUnread =
    tripUnread?.items.find((i) => i.truckId === truckId)?.activeTripUnread ?? 0;
  // The screen stays mounted under anything pushed on top (DM, person card,
  // another truck) — the chat must not ack messages while hidden.
  const screenFocused = useIsFocused();
  const [newTripOpen, setNewTripOpen] = useState(false);
  // A trip picked from the Trips tab opens its chat; falls back to the active trip.
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  // Back = up to the list the panel was opened from (My Trucks / Fleet /
  // Trips / person card), skipping trucks or chats stacked on top by a push
  // or the bell; opened from the Menu or cold → My Trucks.
  // No trip to show → the driver DM takes the trip chat's place (the truck's
  // trips, already loaded for the Trips tab, give the "last trip" line).
  const chatTripId = selectedTripId ?? activeTripId;
  const me = useUser();
  const { data: truckTrips } = useTripsByTruck(truckId);
  const dmPeerId = truckLoading
    ? null
    : noTripDmPeer({
        hasTrip: !!chatTripId,
        peerId: truck?.currentDriver?.id,
        meId: me?.id,
      });
  const goBack = useBackToSection('/(manager)/my-trucks' as never);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {/* Header — back up to the list + plate. */}
      <View
        style={[
          styles.header,
          { backgroundColor: c.card, borderBottomColor: c.border, paddingTop: insets.top + Spacing.xs },
        ]}
      >
        <Pressable onPress={goBack} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="chevron-back" size={26} color={c.foreground} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.plate, { color: c.foreground }]} numberOfLines={1}>
            {/* A push / the bell opens this by id only — take the plate from the
                truck itself; blank while it loads, never the list's name. */}
            {plate || truck?.plate || (truckLoading ? '' : t('nav.items.trucks', 'Вантажівка'))}
          </Text>
          {/* Водій → його картка */}
          <Pressable
            disabled={!truck?.currentDriver}
            onPress={() => router.push(`/(manager)/person/${truck?.currentDriver?.id}` as never)}
            hitSlop={{ top: 4, bottom: 8, left: 4, right: 12 }}
          >
            {driverName ? (
              <Text style={[styles.driverSub, { color: c.mutedForeground }]} numberOfLines={1}>
                {t('truck.driverLabel', 'Водій')}: <Text style={{ color: c.primary, fontWeight: '600' }}>{driverName}</Text>
              </Text>
            ) : null}
            {driverName && lastSeen ? (
              <Text style={[styles.lastSeen, { color: c.mutedForeground }]} numberOfLines={1}>
                {lastSeen}
              </Text>
            ) : null}
          </Pressable>
        </View>
        <NotificationsBell />
        <Pressable
          onPress={() => setNewTripOpen(true)}
          hitSlop={10}
          style={[styles.newTripBtn, { backgroundColor: c.primary }]}
          accessibilityLabel={t('truckPanel.newTrip.button', 'Новий рейс')}
        >
          <Ionicons name="add" size={22} color={c.primaryForeground} />
        </Pressable>
      </View>

      {/* Tab panel — at the top, under the header (like the web). */}
      <View style={[styles.tabbar, { backgroundColor: c.card, borderBottomColor: c.border }]}>
        {TABS.map((x) => {
          const active = x.key === tab;
          const color = active ? c.primary : c.mutedForeground;
          return (
            <Pressable key={x.key} onPress={() => setTab(x.key)} style={styles.tabBtn}>
              <View>
                <Ionicons name={x.icon} size={22} color={color} />
                {x.key === 'chat' && chatUnread > 0 && (
                  <View style={[styles.tabDot, { backgroundColor: c.destructive, borderColor: c.card }]} />
                )}
              </View>
              <Text style={[styles.tabLabel, { color, fontWeight: active ? '700' : '500' }]}>
                {t(x.labelKey, x.fallback)}
              </Text>
              <View style={[styles.tabUnderline, { backgroundColor: active ? c.primary : 'transparent' }]} />
            </Pressable>
          );
        })}
      </View>

      <KeyboardPaddingView style={styles.fill}>
        <View style={styles.content}>
          {tab === 'chat' && dmPeerId ? (
            <NoTripDm
              peerId={dmPeerId}
              peerRole="driver"
              lastTrip={lastFinishedTrip(truckTrips)}
              active={screenFocused}
            />
          ) : tab === 'chat' ? (
            <TripChat
              tripId={chatTripId}
              isFocused={tab === 'chat' && screenFocused}
              loading={truckLoading}
              focusMessageId={typeof messageId === 'string' ? messageId : undefined}
            />
          ) : tab === 'trips' ? (
            <TripsTab
              truckId={truckId ?? ''}
              onOpenTrip={(id) => {
                setSelectedTripId(id);
                setTab('chat');
              }}
              onNewTrip={() => setNewTripOpen(true)}
            />
          ) : tab === 'documents' ? (
            <DocumentsTab truckId={truckId ?? ''} />
          ) : tab === 'alarm' && truck ? (
            <AlarmTab truck={truck} />
          ) : tab === 'info' && truck ? (
            <InfoTab truck={truck} activeTripId={activeTripId} />
          ) : (
            <TabContent tab={tab} />
          )}
        </View>
      </KeyboardPaddingView>

      <TripForm
        truckId={truckId ?? ''}
        trip={null}
        defaultDriverId={truck?.currentDriver?.id}
        visible={newTripOpen}
        onClose={() => setNewTripOpen(false)}
      />
    </View>
  );
}

function TabContent({ tab }: { tab: Tab }) {
  const { t } = useTranslation();
  const meta = TABS.find((x) => x.key === tab)!;
  return (
    <ScreenPlaceholder
      icon={meta.icon}
      title={t(meta.labelKey, meta.fallback)}
      subtitle={t('common.soon', 'Скоро')}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.sm,
    paddingBottom: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: Spacing.sm,
  },
  backBtn: { padding: 4 },
  plate: { fontSize: 18, fontWeight: '700', letterSpacing: 0.5 },
  driverSub: { fontSize: 12, marginTop: 1 },
  // Own small line under the driver: "останній вхід 12:30".
  lastSeen: { fontSize: 11, marginTop: 1 },
  newTripBtn: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  fill: { flex: 1 },
  content: { flex: 1 },
  tabbar: {
    flexDirection: 'row',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingTop: Spacing.sm,
  },
  tabBtn: { flex: 1, alignItems: 'center', gap: 3, paddingTop: 2 },
  tabDot: {
    position: 'absolute',
    top: -2,
    right: -5,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
  },
  tabLabel: { fontSize: 10 },
  tabUnderline: { height: 2, width: '70%', marginTop: 4, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
});
