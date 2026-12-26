import { Ionicons } from '@expo/vector-icons';
import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardPaddingView } from '@/components/keyboard-padding-view';
import { LicensePlate } from '@/components/license-plate';
import { NoTripDm } from '@/components/no-trip-dm';
import { DayPlanTab } from '@/components/planner/day-plan-tab';
import { Button } from '@/components/planner/form-parts';
import { StatusRail } from '@/components/planner/status-rail';
import { ScreenPlaceholder } from '@/components/screen-placeholder';
import { TripChat } from '@/components/trip-chat';
import { TripForm } from '@/components/trip-form';
import { Colors, Spacing } from '@/constants/theme';
import { useBackToParent } from '@/hooks/use-back-to-parent';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useBoardUnread, usePlannerBoard } from '@/hooks/use-planner';
import { useTripsByTruck } from '@/hooks/use-trips';
import type { ParkingDraft } from '@/lib/day-plan';
import { fullName } from '@/lib/format';
import { lastFinishedTrip } from '@/lib/no-trip';
import { boardStage, type BoardTruck } from '@/lib/planner';
import { useUser } from '@/store/auth';

type Tab = 'chat' | 'task' | 'plan';
const TABS: { key: Tab; label: string }[] = [
  { key: 'chat', label: 'truck.tabs.chat' },
  { key: 'task', label: 'planner.tabs.task' },
  { key: 'plan', label: 'planner.dayPlan.title' },
];

/**
 * One truck of the planner: its trip chat (or the driver's DMs), the task and
 * the day plan, with the order's way on top — the web's side panel
 * (planner-panel.tsx) as a screen.
 */
export default function PlannerTruckScreen() {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const { truckId, tab, scope, date, tripId, parkings } = useLocalSearchParams<{
    truckId: string;
    tab?: string;
    scope?: string;
    /** The day to plan and the trip to edit, picked in the calendar. */
    date?: string;
    tripId?: string;
    /** Parkings picked on the planner's map (JSON), for the day plan. */
    parkings?: string;
  }>();
  const me = useUser();
  const isLead = me?.role === 'TEAMLEAD' || me?.role === 'ADMIN';
  const { data: board, isLoading } = usePlannerBoard(isLead || scope === 'all' ? 'all' : 'my');
  const truck = board?.trucks.find((x) => x.id === truckId);
  const goBack = useBackToParent('/(manager)/planner' as never);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <View
        style={[
          styles.header,
          { backgroundColor: c.card, borderBottomColor: c.border, paddingTop: insets.top + Spacing.xs },
        ]}
      >
        <Pressable
          onPress={goBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('planner.phone.back')}
          style={styles.iconBtn}
        >
          <Ionicons name="chevron-back" size={26} color={c.foreground} />
        </Pressable>
        <View style={styles.fill}>
          {truck ? (
            <>
              <View style={styles.who}>
                <LicensePlate plate={truck.plate} />
                <Text
                  style={[styles.driver, { color: truck.driver ? c.foreground : c.mutedForeground }]}
                  numberOfLines={1}
                >
                  {truck.driver ? fullName(truck.driver) : t('planner.noDriver')}
                </Text>
              </View>
              <Text style={[styles.sub, { color: c.mutedForeground }]} numberOfLines={1}>
                {truck.trip
                  ? `${t(`tripStatus.${boardStage(truck.trip)}`)} · ${truck.trip.title}`
                  : t('planner.columns.FREE')}
              </Text>
            </>
          ) : null}
        </View>
        {truck ? (
          <Pressable
            onPress={() =>
              router.push({
                pathname: '/(manager)/truck/[truckId]',
                params: { truckId: truck.id, plate: truck.plate },
              } as never)
            }
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('planner.tabs.truck')}
            style={styles.iconBtn}
          >
            <Ionicons name="open-outline" size={22} color={c.primary} />
          </Pressable>
        ) : null}
      </View>

      {truck && board ? (
        <TruckTabs
          key={`${truck.id}:${date ?? ''}:${tripId ?? ''}:${parkings ?? ''}`}
          truck={truck}
          today={board.now.slice(0, 10)}
          date={date}
          tripId={tripId}
          parkings={parkings}
          initialTab={tab === 'plan' || tab === 'task' ? tab : 'chat'}
        />
      ) : isLoading ? (
        <ActivityIndicator color={c.primary} style={styles.spinner} />
      ) : (
        <ScreenPlaceholder icon="bus-outline" title={t('planner.phone.truckGone')} />
      )}
    </View>
  );
}

/** A link from outside can carry anything here: only a real list goes into the plan. */
function pickedParkings(json?: string): ParkingDraft[] | undefined {
  try {
    const list: unknown = json && JSON.parse(json);
    if (!Array.isArray(list)) return undefined;
    const text = (x: unknown) => (typeof x === 'string' ? x : '');
    return list.map((p) => ({
      name: text(p?.name),
      address: text(p?.address),
      coords: text(p?.coords),
      guarded: p?.guarded === true,
    }));
  } catch {
    return undefined;
  }
}

function TruckTabs({
  truck,
  today,
  date,
  tripId,
  parkings,
  initialTab,
}: {
  truck: BoardTruck;
  today: string;
  date?: string;
  /** The trip for "Завдання" instead of the current one. */
  tripId?: string;
  parkings?: string;
  initialTab: Tab;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const me = useUser();
  // Stays mounted under the full truck screen: must not ack messages there.
  const focused = useIsFocused();
  const unread = useBoardUnread()(truck);
  const { data: trips, isLoading } = useTripsByTruck(truck.id);
  const taskId = tripId ?? truck.trip?.id;
  const task = trips?.find((x) => x.id === taskId && !x.deletedAt) ?? null;
  // The day plan is about the current trip, whichever task is open.
  const trip = trips?.find((x) => x.id === truck.trip?.id && !x.deletedAt);
  const stops = useMemo(() => [...(trip?.stops ?? [])].sort((a, b) => a.order - b.order), [trip]);

  // Same rules as the web panel and the server.
  const mine = truck.manager?.id === me?.id;
  const canChat = me?.role === 'ADMIN' || mine || !!trips?.some((x) => x.manager?.id === me?.id && !x.deletedAt);
  const canPlan = me?.role === 'ADMIN' || me?.role === 'TEAMLEAD' || mine;
  const allowed = (x: Tab) => (x === 'chat' ? canChat : x === 'plan' ? canPlan : true);

  const [want, setWant] = useState<Tab>(initialTab);
  // The truck's trips decide whether the chat is open to me: don't jump away yet.
  const deciding = want === 'chat' && !canChat && isLoading;
  const tab: Tab = allowed(want) || deciding ? want : canPlan ? 'plan' : 'task';
  // The forms stay mounted once opened: a look at the chat must not lose what is typed.
  const [seen, setSeen] = useState<Partial<Record<Tab, true>>>({});
  if (!deciding && !seen[tab]) setSeen({ ...seen, [tab]: true });

  const picked = useMemo(() => pickedParkings(parkings), [parkings]);
  const [newTask, setNewTask] = useState(false);
  const peerId = truck.driver && truck.driver.id !== me?.id ? truck.driver.id : null;

  return (
    <>
      {truck.trip ? <StatusRail key={truck.trip.id} tripId={truck.trip.id} /> : null}
      <View
        accessibilityRole="tablist"
        style={[styles.tabs, { backgroundColor: c.card, borderBottomColor: c.border }]}
      >
        {TABS.map(({ key, label }) => {
          const on = key === tab;
          const off = !allowed(key);
          return (
            <Pressable
              key={key}
              disabled={off}
              onPress={() => setWant(key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on, disabled: off }}
              style={[styles.tab, { borderBottomColor: on ? c.primary : 'transparent', opacity: off ? 0.4 : 1 }]}
            >
              <Text
                numberOfLines={1}
                style={[styles.tabText, { color: on ? c.primary : c.mutedForeground, fontWeight: on ? '700' : '500' }]}
              >
                {t(label)}
              </Text>
              {key === 'chat' && unread > 0 && !on ? (
                <View style={[styles.dot, { backgroundColor: c.destructive }]} />
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {deciding ? (
        <ActivityIndicator color={c.primary} style={styles.spinner} />
      ) : tab === 'chat' ? (
        <KeyboardPaddingView style={styles.fill}>
          {truck.trip ? (
            <TripChat key={truck.trip.id} tripId={truck.trip.id} isFocused={focused} />
          ) : peerId ? (
            <NoTripDm
              key={peerId}
              peerId={peerId}
              peerRole="driver"
              lastTrip={lastFinishedTrip(trips)}
              active={focused}
            />
          ) : (
            <ScreenPlaceholder icon="chatbubbles-outline" title={t('planner.noDriver')} />
          )}
        </KeyboardPaddingView>
      ) : null}

      {seen.task ? (
        <View style={tab === 'task' ? styles.fill : styles.hidden}>
          {task ? (
            <TripForm key={task.id} inline visible truckId={truck.id} trip={task} onClose={() => {}} />
          ) : isLoading ? (
            <ActivityIndicator color={c.primary} style={styles.spinner} />
          ) : (
            <View style={styles.noTask}>
              <Text style={[styles.noTaskText, { color: c.mutedForeground }]}>{t('planner.tabs.noTask')}</Text>
              <Button kind="primary" icon="add" label={t('planner.newTask')} onPress={() => setNewTask(true)} />
            </View>
          )}
        </View>
      ) : null}

      {seen.plan && canPlan ? (
        <View style={tab === 'plan' ? styles.fill : styles.hidden}>
          <DayPlanTab truck={truck} today={today} initialDate={date} stops={stops} withParkings={picked} />
        </View>
      ) : null}

      {newTask ? (
        <TripForm
          truckId={truck.id}
          subtitle={truck.plate}
          defaultDriverId={truck.driver?.id}
          visible
          onClose={() => setNewTask(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1, minWidth: 0 },
  hidden: { display: 'none' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    paddingBottom: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconBtn: { minWidth: 34, minHeight: 34, alignItems: 'center', justifyContent: 'center' },
  who: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  driver: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '700' },
  sub: { fontSize: 12.5, marginTop: 3 },
  spinner: { paddingVertical: Spacing.xl * 2 },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  tab: { flex: 1, minHeight: 46, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, paddingHorizontal: 4 },
  tabText: { fontSize: 14.5 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  noTask: { alignItems: 'center', gap: Spacing.lg, paddingVertical: Spacing.xl * 2, paddingHorizontal: Spacing.xl },
  noTaskText: { fontSize: 15, textAlign: 'center' },
});
