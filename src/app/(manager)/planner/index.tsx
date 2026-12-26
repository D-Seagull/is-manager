import { Ionicons } from '@expo/vector-icons';
import { isAxiosError } from 'axios';
import { router } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  // eslint-disable-next-line no-restricted-imports -- horizontal pager and pill strip; the lists inside own the inset
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

import { InsetFlatList } from '@/components/inset-list';
import { BoardCard } from '@/components/planner/board-card';
import { CalendarView } from '@/components/planner/calendar-view';
import { CardSheet, type CardSheetView } from '@/components/planner/card-sheet';
import { MapView } from '@/components/planner/map/map-view';
import { OrderModal } from '@/components/planner/order-modal';
import { ManagerSheet, ScopeSheet, scopeLabelKey } from '@/components/planner/scope-sheets';
import { Dot, SearchField } from '@/components/planner/sheet';
import { amber, COLUMN_COLOR } from '@/components/planner/tones';
import { ReassignTruckModal } from '@/components/reassign-truck-modal';
import { ScreenPlaceholder } from '@/components/screen-placeholder';
import { SectionHeader } from '@/components/section-header';
import { TripForm } from '@/components/trip-form';
import type { TripStage } from '@/constants/trip-status';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { CompanyUser } from '@/hooks/use-company-users';
import {
  useAssignableManagers,
  useBoardFollowsMessages,
  useBoardStatusMove,
  useBoardUnread,
  useHandOver,
  usePlannerBoard,
  useSetCardOrder,
  useSetRepair,
  useSetScheduled,
} from '@/hooks/use-planner';
import { fullName } from '@/lib/format';
import { formatTime } from '@/lib/format-date';
import {
  BOARD_COLUMNS,
  boardMove,
  displayColumn,
  groupBoard,
  hasOwnOrder,
  isStepBack,
  matchesBoardTruck,
  type BoardColumn,
  type BoardScope,
  type BoardTruck,
} from '@/lib/planner';
import { defaultPick, teamOf, trucksInPick, type PlannerPick } from '@/lib/planner-scope';
import type { CalendarTrip } from '@/lib/planner-calendar';
import { useUser } from '@/store/auth';
import { usePlannerPrefs, type PlannerView } from '@/store/planner-prefs';

const VIEWS: { view: PlannerView; icon: keyof typeof Ionicons.glyphMap }[] = [
  { view: 'board', icon: 'albums-outline' },
  { view: 'calendar', icon: 'calendar-outline' },
  { view: 'map', icon: 'map-outline' },
];

const isUnreachable = (e: unknown) => isAxiosError(e) && !e.response;

/**
 * The dispatcher planner: the board, one column at a time (the web shows all
 * five side by side), the calendar or the map. The same cards, moves and questions as
 * is-fleet-frontend/src/app/(app)/planner/page.tsx.
 */
export default function PlannerScreen() {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const { width } = useWindowDimensions();
  const me = useUser();
  // A teamlead gets the whole company once and narrows it here: the counts
  // need it anyway, and switching is instant.
  const isLead = me?.role === 'TEAMLEAD' || me?.role === 'ADMIN';

  const [picked, setPicked] = useState<PlannerPick | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [col, setCol] = useState<BoardColumn>('FREE');
  const [scopeOpen, setScopeOpen] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [menu, setMenu] = useState<{ truckId: string; view: CardSheetView } | null>(null);
  const [taskFor, setTaskFor] = useState<BoardTruck | null>(null);
  const [reassign, setReassign] = useState<{ truck: BoardTruck; trip: { id: string; title: string } } | null>(null);
  const view = usePlannerPrefs((s) => s.view);
  const setView = usePlannerPrefs((s) => s.setView);
  const [ordering, setOrdering] = useState<BoardColumn | null>(null);
  const [pulling, setPulling] = useState(false);

  const boardScope: BoardScope = isLead ? 'all' : picked?.scope === 'all' ? 'all' : 'my';
  const { data: board, isLoading, isError, failureReason, dataUpdatedAt, refetch } = usePlannerBoard(boardScope);
  useBoardFollowsMessages();
  const { managers, isLoading: managersLoading } = useAssignableManagers();
  const team = useMemo(() => teamOf(managers, me?.id), [managers, me?.id]);
  const unreadOf = useBoardUnread();

  const moveStatus = useBoardStatusMove(boardScope);
  const setScheduled = useSetScheduled(boardScope);
  const setRepair = useSetRepair(boardScope);
  const setCardOrder = useSetCardOrder(boardScope);
  const handOverTo = useHandOver(boardScope);

  const all = useMemo(() => board?.trucks ?? [], [board]);
  const start = defaultPick(all, isLead, me?.id);
  const hasOwn = !isLead || start.scope === 'my';
  const { scope, managerId } = picked && (picked.scope !== 'my' || hasOwn) ? picked : start;
  const inScope = useMemo(
    () => (isLead ? trucksInPick(all, { scope, managerId: null }, me?.id, team) : all),
    [isLead, all, scope, me?.id, team],
  );
  const trucks = useMemo(
    () => (managerId ? inScope.filter((x) => x.manager?.id === managerId) : inScope),
    [inScope, managerId],
  );
  const columns = useMemo(() => groupBoard(trucks, query, unreadOf), [trucks, query, unreadOf]);
  /** Several managers at once: name them on the cards. */
  const mixed = isLead && scope !== 'my' && !managerId;
  const canPlan = useCallback(
    (truck: BoardTruck) => isLead || truck.manager?.id === me?.id,
    [isLead, me?.id],
  );
  const calendarTrucks = useMemo(() => trucks.filter((x) => matchesBoardTruck(x, query)), [trucks, query]);
  /** All of them, those of the chosen scope first. */
  const mapTrucks = useMemo(() => [...new Set([...trucks, ...all])], [trucks, all]);
  const menuTruck = menu ? all.find((x) => x.id === menu.truckId) : undefined;
  const loading = isLoading || (scope === 'team' && managersLoading);
  const offline = isUnreachable(failureReason);

  // ── one column at a time ──
  const pager = useRef<ScrollViewInstance>(null);
  const pills = useRef<ScrollViewInstance>(null);
  const pillX = useRef<Partial<Record<BoardColumn, number>>>({});
  // The page a tapped pill scrolls to: columns on the way don't light up.
  const going = useRef<number | null>(null);
  const show = (next: BoardColumn) => {
    setCol(next);
    pills.current?.scrollTo({ x: Math.max(0, (pillX.current[next] ?? 0) - Spacing.xl), animated: true });
  };
  const goTo = (next: BoardColumn) => {
    going.current = BOARD_COLUMNS.indexOf(next);
    pager.current?.scrollTo({ x: going.current * width, animated: true });
    show(next);
  };
  const onPagerScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const page = Math.round(e.nativeEvent.contentOffset.x / width);
    if (going.current !== null) {
      if (page === going.current) going.current = null;
      return;
    }
    const next = BOARD_COLUMNS[page];
    if (next && next !== col) show(next);
  };

  // ── what the cards do ──
  // Stable, so a swipe or a letter in the search doesn't redraw every card.
  const openTruck = useCallback(
    (truck: BoardTruck, tab: 'chat' | 'task' | 'plan' = 'chat', at?: { date?: string; tripId?: string; parkings?: string }) =>
      router.push({
        pathname: '/(manager)/planner/[truckId]',
        params: { truckId: truck.id, tab, scope: boardScope, ...at },
      } as never),
    [boardScope],
  );
  const openPlan = useCallback((truck: BoardTruck) => openTruck(truck, 'plan'), [openTruck]);
  const openMenu = useCallback((truck: BoardTruck) => setMenu({ truckId: truck.id, view: 'move' }), []);
  const openStatus = useCallback((truck: BoardTruck) => setMenu({ truckId: truck.id, view: 'status' }), []);

  const schedule = (truck: BoardTruck, scheduled: boolean, quiet = false) =>
    setScheduled.mutate(
      { truckId: truck.id, date: board!.now.slice(0, 10), scheduled },
      { onError: () => !quiet && Alert.alert(t('planner.move.scheduleFailed')) },
    );

  /** Mark under repair or back in work; a truck on a trip stays in its column. */
  const markRepair = (truck: BoardTruck, repair: boolean) =>
    setRepair.mutate(
      { truckId: truck.id, repair },
      {
        onSuccess: () => {
          if (repair && truck.trip) Alert.alert(t('planner.move.repairKept', { plate: truck.plate }));
        },
        onError: () => Alert.alert(t('planner.move.repairFailed')),
      },
    );

  const saveOrder = (column: BoardColumn, truckIds: string[]) =>
    setCardOrder.mutate({ column, truckIds }, { onError: () => Alert.alert(t('planner.order.failed')) });

  /** Set the current trip's status, after asking. */
  function changeStage(truck: BoardTruck, stage: TripStage, unschedule = false) {
    const { trip } = truck;
    if (!trip) return;
    const finish = stage === 'DELIVERED';
    const back = isStepBack(trip, stage);
    Alert.alert(
      t(finish ? 'planner.move.finishTitle' : 'planner.move.title', { plate: truck.plate }),
      t(back ? 'planner.move.backDesc' : 'planner.move.desc', { trip: trip.title, status: t(`tripStatus.${stage}`) }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t(finish ? 'planner.move.finish' : 'planner.move.confirm'),
          style: back ? 'destructive' : 'default',
          onPress: () => {
            if (unschedule) schedule(truck, false, true);
            moveStatus.mutate(
              { truckId: truck.id, tripId: trip.id, stage },
              { onError: () => Alert.alert(t('planner.move.failed')) },
            );
          },
        },
      ],
    );
  }

  /** A card sent to another column: a mark, a new task, or a confirmed status change. */
  function moveTo(truck: BoardTruck, to: BoardColumn) {
    const move = boardMove(truck, to);
    switch (move?.kind) {
      case 'schedule':
      case 'unschedule':
        return schedule(truck, move.kind === 'schedule');
      case 'repair':
        return markRepair(truck, true);
      case 'repaired':
        if (move.unschedule) schedule(truck, false, true);
        return markRepair(truck, false);
      case 'newTask':
        if (move.unschedule) schedule(truck, false, true);
        return setTaskFor(truck);
      case 'status':
        return changeStage(truck, move.status, move.unschedule);
    }
  }

  const handOver = (truck: BoardTruck, manager: CompanyUser) =>
    handOverTo.mutate({ truckId: truck.id, manager }, { onError: () => Alert.alert(t('planner.handover.failed')) });

  const pull = async () => {
    setPulling(true);
    await refetch();
    setPulling(false);
  };

  const scopes = (['my', 'team', 'all'] as const)
    .filter((s) => (s === 'my' ? hasOwn : s === 'team' ? me?.role === 'TEAMLEAD' : true))
    .map((s) => ({
      scope: s,
      // A plain manager has one scope loaded at a time: no numbers then.
      trucks: isLead ? trucksInPick(all, { scope: s, managerId: null }, me?.id, team) : undefined,
    }));
  const pickedManager =
    managerId && (managerId === me?.id ? t('planner.team.me') : fullName(managers.find((m) => m.id === managerId)));

  const chip = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, a11y: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${a11y}: ${label}`}
      style={({ pressed }) => [styles.chip, { borderColor: c.border, backgroundColor: pressed ? c.muted : c.card }]}
    >
      <Ionicons name={icon} size={15} color={c.mutedForeground} />
      <Text style={[styles.chipText, { color: c.foreground }]} numberOfLines={1}>
        {label}
      </Text>
      <Ionicons name="chevron-down" size={14} color={c.mutedForeground} />
    </Pressable>
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <SectionHeader
        title={t('planner.title')}
        right={
          // The map has its own choice of a truck, with a search in it.
          view === 'map' ? undefined : <Pressable
            onPress={() => {
              if (searching) setQuery('');
              setSearching(!searching);
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('planner.searchPlaceholder')}
            accessibilityState={{ expanded: searching }}
            style={styles.iconBtn}
          >
            <Ionicons name={searching ? 'close' : 'search'} size={22} color={c.foreground} />
          </Pressable>
        }
      />

      <View style={[styles.bar, { backgroundColor: c.card, borderBottomColor: c.border }]}>
        <View accessibilityRole="tablist" accessibilityLabel={t('planner.view.label')} style={[styles.views, { backgroundColor: c.muted }]}>
          {VIEWS.map((x) => {
            const on = x.view === view;
            return (
              <Pressable
                key={x.view}
                onPress={() => setView(x.view)}
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.view, on && { backgroundColor: c.card }, on && styles.viewOn]}
              >
                <Ionicons name={x.icon} size={16} color={on ? c.foreground : c.mutedForeground} />
                <Text
                  style={[styles.viewText, { color: on ? c.foreground : c.mutedForeground, fontWeight: on ? '700' : '500' }]}
                  numberOfLines={1}
                >
                  {t(`planner.view.${x.view}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {searching && view !== 'map' ? (
          <SearchField value={query} onChange={setQuery} placeholder={t('planner.searchPlaceholder')} autoFocus />
        ) : null}
        {/* A lead's choices depend on having own trucks: wait until known. */}
        {board && view !== 'map' ? (
          <View style={styles.chips}>
            {chip('bus-outline', t(scopeLabelKey(scope)), () => setScopeOpen(true), t('planner.scopeLabel'))}
            {isLead && scope === 'team'
              ? chip(
                  'person-outline',
                  pickedManager || t('planner.team.whole'),
                  () => setManagerOpen(true),
                  t('planner.team.pick'),
                )
              : null}
          </View>
        ) : null}
      </View>

      {offline && board ? (
        <View accessibilityRole="alert" style={[styles.offline, { backgroundColor: amber('light').bg }]}>
          <Ionicons name="cloud-offline-outline" size={17} color={amber('light').fg} />
          <Text style={[styles.offlineText, { color: amber('light').fg }]}>
            {t('planner.phone.offline', { time: formatTime(dataUpdatedAt, { hour: '2-digit', minute: '2-digit' }) })}
          </Text>
        </View>
      ) : null}

      {!board && isError ? (
        <View style={styles.center}>
          <ScreenPlaceholder icon="cloud-offline-outline" title={t('planner.phone.loadFailed')} />
          <Pressable
            onPress={() => void refetch()}
            accessibilityRole="button"
            style={[styles.retry, { backgroundColor: c.primary }]}
          >
            <Text style={[styles.retryText, { color: c.primaryForeground }]}>{t('planner.phone.retry')}</Text>
          </Pressable>
        </View>
      ) : loading || !board ? (
        <View style={styles.spinner}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : view === 'map' ? (
        <MapView
          trucks={mapTrucks}
          canPlan={canPlan}
          onPlan={(truck, parkings) => openTruck(truck, 'plan', { parkings: JSON.stringify(parkings) })}
        />
      ) : trucks.length === 0 ? (
        <View style={styles.center}>
          <ScreenPlaceholder
            icon="bus-outline"
            title={t('planner.phone.noTrucks')}
            subtitle={t(
              managerId
                ? 'planner.team.emptyManager'
                : scope === 'my'
                  ? 'planner.emptyMy'
                  : scope === 'team'
                    ? 'planner.team.empty'
                    : 'planner.emptyAll',
            )}
          />
          {scope !== 'all' ? (
            <Pressable
              onPress={() => setPicked({ scope: 'all', managerId: null })}
              accessibilityRole="button"
              style={[styles.retry, { backgroundColor: c.primary }]}
            >
              <Text style={[styles.retryText, { color: c.primaryForeground }]}>{t('planner.phone.showAll')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : view === 'calendar' ? (
        <CalendarView
          trucks={calendarTrucks}
          pick={{ scope, managerId }}
          groupsFor={mixed ? me?.id : undefined}
          now={board.now}
          canPlan={canPlan}
          onOpenPlan={(truck, date) => openTruck(truck, 'plan', { date })}
          onOpenTask={(truck, tripId) => openTruck(truck, 'task', { tripId })}
          onReassign={(truck: BoardTruck, trip: CalendarTrip) => setReassign({ truck, trip })}
          onRefresh={refetch}
        />
      ) : (
        <>
          <View>
            <ScrollView
              ref={pills}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.pills}
              accessibilityRole="tablist"
            >
              {BOARD_COLUMNS.map((x) => {
                const on = x === col;
                return (
                  <Pressable
                    key={x}
                    onPress={() => goTo(x)}
                    onLayout={(e) => {
                      pillX.current[x] = e.nativeEvent.layout.x;
                    }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${t(`planner.columns.${x}`)}, ${columns[x].length}`}
                    hitSlop={{ top: 4, bottom: 4 }}
                    style={[
                      styles.pill,
                      { borderColor: on ? COLUMN_COLOR[x] : c.border, backgroundColor: on ? c.card : 'transparent' },
                    ]}
                  >
                    <Dot color={COLUMN_COLOR[x]} size={10} />
                    {on ? (
                      <Text style={[styles.pillText, { color: c.foreground }]}>{t(`planner.columns.${x}`)}</Text>
                    ) : null}
                    <Text style={[styles.pillCount, { color: c.mutedForeground }]}>{columns[x].length}</Text>
                  </Pressable>
                );
              })}
              {hasOwnOrder(columns[col], col) ? (
                <Pressable
                  onPress={() => saveOrder(col, [])}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={t('planner.order.reset')}
                  style={styles.iconBtn}
                >
                  <Ionicons name="refresh" size={19} color={c.mutedForeground} />
                </Pressable>
              ) : null}
            </ScrollView>
          </View>

            <ScrollView
              ref={pager}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              scrollEventThrottle={32}
              onScrollBeginDrag={() => {
                going.current = null;
              }}
              onScroll={onPagerScroll}
              // Mounted again (scope changed) or turned: back to the chosen column.
              onContentSizeChange={() =>
                pager.current?.scrollTo({ x: BOARD_COLUMNS.indexOf(col) * width, animated: false })
              }
              keyboardShouldPersistTaps="handled"
              style={styles.pager}
            >
              {BOARD_COLUMNS.map((x) => (
                <View key={x} style={{ width, backgroundColor: `${COLUMN_COLOR[x]}14` }}>
                  <InsetFlatList
                    insetIOS
                    bottomGap={Spacing.lg}
                    data={columns[x]}
                    keyExtractor={(truck) => truck.id}
                    contentContainerStyle={styles.cards}
                    keyboardShouldPersistTaps="handled"
                    initialNumToRender={6}
                    refreshControl={
                      <RefreshControl refreshing={pulling && x === col} onRefresh={pull} tintColor={c.primary} />
                    }
                    ListEmptyComponent={
                      <Text style={[styles.empty, { color: c.mutedForeground }]}>{t('planner.emptyColumn')}</Text>
                    }
                    renderItem={({ item }) => (
                      <BoardCard
                        truck={item}
                        column={x}
                        now={board.now}
                        unread={unreadOf(item)}
                        managerName={
                          mixed && item.manager
                            ? item.manager.id === me?.id
                              ? t('planner.team.me')
                              : fullName(item.manager)
                            : undefined
                        }
                        canPlan={canPlan(item)}
                        onOpen={openTruck}
                        onMenu={openMenu}
                        onStatus={openStatus}
                        onNewTask={setTaskFor}
                        onPlan={openPlan}
                      />
                    )}
                  />
                </View>
              ))}
            </ScrollView>
        </>
      )}

      {scopeOpen ? (
        <ScopeSheet
          scopes={scopes}
          value={scope}
          onPick={(s) => setPicked({ scope: s, managerId: null })}
          onClose={() => setScopeOpen(false)}
        />
      ) : null}
      {managerOpen ? (
        <ManagerSheet
          team={team}
          meId={me?.id}
          trucks={inScope}
          value={managerId}
          onPick={(id) => setPicked({ scope, managerId: id })}
          onClose={() => setManagerOpen(false)}
        />
      ) : null}
      {menu && menuTruck ? (
        <CardSheet
          truck={menuTruck}
          view={menu.view}
          managers={isLead ? managers : undefined}
          boardTrucks={all}
          onView={(view) => setMenu({ ...menu, view })}
          onClose={() => setMenu(null)}
          onMove={(to) => moveTo(menuTruck, to)}
          onStage={(stage) => changeStage(menuTruck, stage)}
          onRepair={(on) => markRepair(menuTruck, on)}
          onReassign={() => menuTruck.trip && setReassign({ truck: menuTruck, trip: menuTruck.trip })}
          onOrder={() => setOrdering(displayColumn(menuTruck))}
          onHandOver={(manager) => handOver(menuTruck, manager)}
        />
      ) : null}
      {ordering ? (
        <OrderModal
          column={ordering}
          cards={groupBoard(trucks, '', unreadOf)[ordering]}
          onClose={() => setOrdering(null)}
          onSave={(ids) => saveOrder(ordering, ids)}
        />
      ) : null}
      {reassign ? (
        <ReassignTruckModal
          trip={{ ...reassign.trip, truck: { id: reassign.truck.id, plate: reassign.truck.plate } }}
          visible
          onClose={() => setReassign(null)}
          onDone={() => setReassign(null)}
        />
      ) : null}
      {taskFor ? (
        <TripForm
          truckId={taskFor.id}
          subtitle={taskFor.plate}
          defaultDriverId={taskFor.driver?.id}
          visible
          onClose={() => setTaskFor(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  bar: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, gap: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  views: { flexDirection: 'row', borderRadius: Radius.lg, padding: 3 },
  view: { flex: 1, minHeight: 36, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: Radius.md, paddingHorizontal: 6 },
  viewOn: { shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
  viewText: { fontSize: 13.5, flexShrink: 1 },
  chips: { flexDirection: 'row', gap: Spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 19,
    paddingHorizontal: Spacing.md,
    flexShrink: 1,
  },
  chipText: { fontSize: 13.5, fontWeight: '600', flexShrink: 1 },
  offline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  offlineText: { fontSize: 14, fontWeight: '600', flex: 1 },
  spinner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  center: { flex: 1, paddingBottom: Spacing.xl },
  retry: { alignSelf: 'center', minHeight: 46, borderRadius: Radius.md, paddingHorizontal: Spacing.xl, justifyContent: 'center', marginBottom: Spacing.xl },
  retryText: { fontSize: 15, fontWeight: '700' },
  pills: { gap: 6, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, borderWidth: 1, borderRadius: 19, paddingHorizontal: 12 },
  pillText: { fontSize: 13.5, fontWeight: '700' },
  pillCount: { fontSize: 13, fontWeight: '600' },
  pager: { flex: 1 },
  cards: { padding: Spacing.md, gap: 10 },
  empty: { textAlign: 'center', paddingVertical: Spacing.xl, fontSize: 14 },
});
