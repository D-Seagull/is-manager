import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';

import { InsetScrollView } from '@/components/inset-list';
import { LicensePlate } from '@/components/license-plate';
import { IdleTag, StatTags } from '@/components/planner/badges';
import { CalendarTruckRow, type RowActions } from '@/components/planner/calendar-parts';
import { MAX_DAYS, MoveTripSheet, PeriodSheet, type Span } from '@/components/planner/calendar-sheets';
import { Button } from '@/components/planner/form-parts';
import { afterSheet } from '@/components/planner/sheet';
import { amber } from '@/components/planner/tones';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useDeleteDayPlanDraft, usePlannerCalendar, useShiftTripDates } from '@/hooks/use-planner';
import {
  cellsHeight,
  dayWidth,
  DENSITIES,
  isShaded,
  isWeekend,
  LAYOUT,
  rangeLabel,
  windowOf,
  type Density,
} from '@/lib/calendar-layout';
import { fullName } from '@/lib/format';
import { formatDate } from '@/lib/format-date';
import { enqueueMessage } from '@/lib/outbox';
import { idleHours, type BoardTruck } from '@/lib/planner';
import {
  addDays,
  calendarDays,
  calendarRow,
  daysBetween,
  shiftTrip,
  tripSpan,
  weekStart,
  type CalendarRow,
  type CalendarTrip,
} from '@/lib/planner-calendar';
import { groupByManager, type ManagerGroup, type PlannerPick } from '@/lib/planner-scope';
import { composeShiftMessage } from '@/lib/shift-trip';
import { useUser } from '@/store/auth';
import { usePlannerPrefs } from '@/store/planner-prefs';

const DENSITY_ICON: Record<Density, keyof typeof Ionicons.glyphMap> = {
  full: 'reorder-two-outline',
  compact: 'reorder-four-outline',
  overview: 'grid-outline',
};
/** The scroll distance that counts as "at the edge". */
const EDGE = 40;
/** Rows are drawn by blocks of this height, days by blocks of so many. */
const ROW_BLOCK = 400;
const DAY_BLOCK: Record<Density, number> = { full: 3, compact: 5, overview: 10 };
const GROUP_H = 42;

const weekday = (d: string) => {
  const s = formatDate(`${d}T12:00:00`, { weekday: 'short' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const shortMonth = (d: string) => formatDate(`${d}T12:00:00`, { month: 'short' }).replace('.', '');

type Item =
  | { kind: 'group'; key: string; y: number; h: number; group: ManagerGroup }
  | { kind: 'truck'; key: string; y: number; h: number; truck: BoardTruck; row: CalendarRow };

/**
 * The calendar plan: trucks as rows, days as columns, the truck column in
 * place while the days scroll — the web's calendar-view.tsx on a phone. A long
 * press on a trip replaces dragging it.
 */
export function CalendarView({
  trucks,
  pick,
  groupsFor,
  now,
  canPlan,
  onOpenPlan,
  onOpenTask,
  onReassign,
  onRefresh,
}: {
  trucks: BoardTruck[];
  pick: PlannerPick;
  /** My id: group the rows by manager, mine first. None = plain rows. */
  groupsFor?: string;
  /** The board's wall clock, "YYYY-MM-DD HH:mm". */
  now: string;
  canPlan: (truck: BoardTruck) => boolean;
  onOpenPlan: (truck: BoardTruck, date: string) => void;
  onOpenTask: (truck: BoardTruck, tripId: string) => void;
  onReassign: (truck: BoardTruck, trip: CalendarTrip) => void;
  /** Pulled down: refresh the board too. */
  onRefresh: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const me = useUser();
  const today = now.slice(0, 10);
  const { width: screen, height: screenH } = useWindowDimensions();
  const density = usePlannerPrefs((s) => s.density);
  const setDensity = usePlannerPrefs((s) => s.setDensity);
  const { truckCol, lane, minDays } = LAYOUT[density];
  const room = screen - truckCol;

  // The loaded days: from a Monday, `days` long — null = up to the end of the
  // queue (the server decides). Scrolling to an edge adds a week.
  const [span, setSpan] = useState<Span>('queue');
  const [customDays, setCustomDays] = useState(7);
  const [range, setRange] = useState<{ from: string; days: number | null }>(() => ({ from: weekStart(today), days: null }));
  const { from } = range;
  const { data, isLoading, isError, isFetching, refetch } = usePlannerCalendar(pick, from, range.days);
  const count =
    range.days ?? Math.min(MAX_DAYS, Math.max(minDays, data?.from === from ? daysBetween(data.from, data.to) + 1 : 7));
  const days = useMemo(() => calendarDays(from, count), [from, count]);
  // A short period fills the screen.
  const dayW = Math.max(dayWidth(density, screen), room / count);
  const total = count * dayW;
  const maxX = Math.max(0, total - room);

  // ── scrolling ──
  const scroller = useRef<ScrollViewInstance>(null);
  const [scrollX] = useState(() => new Animated.Value(0));
  const x = useRef(0);
  const [first, setFirst] = useState(0);
  const [rowBlock, setRowBlock] = useState(0);
  const [bodyH, setBodyH] = useState(screenH);
  const perScreen = Math.max(1, Math.round(room / dayW));
  const shown = { first: days[Math.min(first, count - 1)], last: days[Math.min(first + perScreen - 1, count - 1)] };
  /** Where to be once the new days are laid out: this date at the left edge. */
  const goal = useRef<{ day: string; offset: number } | null>(null);
  const homeDay = useCallback(
    // Today on screen with the day before it, or the week's start when both fit.
    (start: string, size = density) => {
      const fit = Math.round((screen - LAYOUT[size].truckCol) / dayWidth(size, screen));
      return daysBetween(start, today) < fit ? start : addDays(today, -1);
    },
    [today, density, screen],
  );
  const started = useRef(false);

  const jump = useCallback(() => {
    if (!started.current) {
      started.current = true;
      goal.current = { day: homeDay(from), offset: 0 };
    }
    const g = goal.current;
    if (!g) return;
    const to = Math.min(maxX, Math.max(0, daysBetween(from, g.day) * dayW + g.offset));
    scroller.current?.scrollTo({ x: to, animated: false });
    x.current = to;
    setFirst(Math.floor((to + dayW / 2) / dayW));
  }, [from, dayW, maxX, homeDay]);
  useLayoutEffect(jump, [jump, isLoading]);

  /** One more week before / after; what is on screen stays in place. */
  const extending = useRef(false);
  const extend = (side: 'before' | 'after', then?: string) => {
    if (extending.current) return;
    extending.current = true;
    // iOS lets go past the edge while bouncing: no day is there.
    const px = Math.max(0, Math.min(maxX, x.current));
    const at = Math.min(count - 1, Math.floor(px / dayW));
    goal.current = then ? { day: then, offset: 0 } : { day: days[at], offset: px - at * dayW };
    const n = Math.min(MAX_DAYS, count + 7);
    // Not forever: at the limit a week goes from the other end.
    const start = side === 'before' ? addDays(from, -7) : addDays(from, count + 7 - n);
    setRange({ from: start, days: n });
  };
  useEffect(() => {
    if (!isFetching) extending.current = false;
  }, [isFetching, range]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    x.current = e.nativeEvent.contentOffset.x;
    setFirst(Math.max(0, Math.floor((x.current + dayW / 2) / dayW)));
  };
  const scrolled = useRef(onScroll);
  useLayoutEffect(() => {
    scrolled.current = onScroll;
  });
  // One for good: a new one on every render would detach the native driver.
  // eslint-disable-next-line react-hooks/refs -- the ref is read when scrolled, not while rendering
  const [follow] = useState(() =>
    Animated.event<NativeScrollEvent>([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
      useNativeDriver: true,
      listener: (e) => scrolled.current(e),
    }),
  );
  // Only once it stands still: days added under a moving finger would jump.
  const onSettled = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    x.current = e.nativeEvent.contentOffset.x;
    goal.current = null;
    if (maxX <= 0) return;
    if (x.current < EDGE) extend('before');
    else if (x.current > maxX - EDGE) extend('after');
  };
  const onDragEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (Math.abs(e.nativeEvent.velocity?.x ?? 0) < 0.05) onSettled(e);
  };

  /** Arrows: a week along; past the loaded days, load another one. */
  const step = (dir: -1 | 1) => {
    const at = Math.round(x.current / dayW);
    const to = (at + dir * 7) * dayW;
    if (to < 0) extend('before', addDays(from, at - 7));
    else if (to > maxX + 1) extend('after', addDays(from, at + 7));
    else {
      goal.current = null;
      scroller.current?.scrollTo({ x: to, animated: true });
    }
  };

  const show = (p: Span, start: string, n: number | null, at: string) => {
    setSpan(p);
    goal.current = { day: at, offset: 0 };
    setRange({ from: start, days: n });
    // Same days again: nothing is laid out anew, so go there now.
    if (start === from && (n ?? count) === count) jump();
  };
  const reset = (p: Exclude<Span, 'custom'>) => {
    const start = weekStart(today);
    show(p, start, p === 'queue' ? null : p, homeDay(start));
  };
  const goToday = () => {
    const start = weekStart(today);
    if (span === 'custom') show('custom', start, Math.max(customDays, 7), homeDay(start));
    else reset(span);
  };
  const nextDensity = () => {
    // Today stays on screen if it was there, otherwise the same first day.
    const next = DENSITIES[(DENSITIES.indexOf(density) + 1) % DENSITIES.length];
    const day = shown.first <= today && today <= shown.last ? homeDay(shown.first, next) : shown.first;
    goal.current = { day, offset: 0 };
    setDensity(next);
  };

  // ── what is shown ──
  const [periodOpen, setPeriodOpen] = useState(false);
  const [moving, setMoving] = useState<{ tripId: string; truckId: string; days: number } | null>(null);
  const movingTrip = moving ? data?.trips.find((y) => y.id === moving.tripId) : undefined;
  const movingTruck = moving ? trucks.find((y) => y.id === moving.truckId) : undefined;
  const moveBy = moving?.days ?? 0;
  const preview = useMemo(
    () => (movingTrip && moveBy ? shiftTrip(movingTrip, moveBy) : null),
    [movingTrip, moveBy],
  );
  const previewSpan = preview && tripSpan(preview);

  const [folded, setFolded] = useState<ReadonlySet<string | null>>(new Set());
  const fold = (id: string | null) =>
    setFolded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const rows = useMemo(
    () =>
      new Map(trucks.map((y) => [y.id, calendarRow(y.id, days, data?.trips ?? [], data?.plans ?? [], data?.memos)])),
    [trucks, days, data],
  );
  const items = useMemo(() => {
    const out: Item[] = [];
    let y = 0;
    const groups = groupsFor ? groupByManager(trucks, groupsFor) : [{ id: null, name: null, trucks }];
    for (const group of groups) {
      if (groupsFor) {
        out.push({ kind: 'group', key: `g:${group.id}`, y, h: GROUP_H, group });
        y += GROUP_H;
        if (folded.has(group.id)) continue;
      }
      for (const truck of group.trucks) {
        // While a trip is being moved, its row already shows the new days.
        const row =
          preview?.truckId === truck.id
            ? calendarRow(
                truck.id,
                days,
                (data?.trips ?? []).map((z) => (z.id === preview.id ? preview : z)),
                data?.plans ?? [],
                data?.memos,
              )
            : rows.get(truck.id)!;
        const h = row.lanes * lane + (density === 'full' ? cellsHeight(row.cells, canPlan(truck)) : 8);
        out.push({ kind: 'truck', key: truck.id, y, h, truck, row });
        y += h;
      }
    }
    return { list: out, height: y };
  }, [trucks, groupsFor, folded, rows, preview, days, data, density, lane, canPlan]);

  const [d0, d1] = windowOf(first, first + perScreen, count, DAY_BLOCK[density]);
  const y0 = (rowBlock - 1) * ROW_BLOCK;
  const y1 = (rowBlock + 2) * ROW_BLOCK + bodyH;
  const visible = items.list.filter((i) => i.y + i.h > y0 && i.y < y1);
  const drawnDays = days.slice(d0, d1 + 1);

  // ── actions ──
  const shift = useShiftTripDates();
  const sending = useRef(false);
  const deleteDraft = useDeleteDayPlanDraft();

  /** Move the trip and write to the driver — through to the end even if this screen is left. */
  async function sendShift(trip: CalendarTrip, n: number) {
    if (sending.current) return;
    sending.current = true;
    try {
      const res = await shift.mutateAsync({ tripId: trip.id, days: n });
      // Like a day plan: the trip chat if I run the trip, otherwise a direct message.
      enqueueMessage({
        ...(res.managerId === me?.id
          ? { kind: 'trip' as const, scopeId: res.id }
          : { kind: 'dm' as const, scopeId: res.driverId }),
        content: composeShiftMessage(res, t),
      });
      setMoving(null);
      afterSheet(() => Alert.alert(t('planner.shift.done')));
    } catch {
      setMoving(null);
      afterSheet(() => Alert.alert(t('planner.shift.failed')));
    } finally {
      sending.current = false;
    }
  }

  const removeDraft = (truck: BoardTruck, date: string) =>
    Alert.alert(t('planner.dayPlan.deleteTitle'), `${truck.plate} · ${date.slice(8)}.${date.slice(5, 7)}`, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          deleteDraft.mutate(
            { truckId: truck.id, date },
            { onError: () => Alert.alert(t('planner.dayPlan.deleteFailed')) },
          ),
      },
    ]);

  // Stable for the rows, always the latest inside.
  const latest = useRef<RowActions>(null!);
  useLayoutEffect(() => {
    latest.current = {
      onOpenTask,
      onOpenPlan,
      onDeleteDraft: removeDraft,
      onTripMenu: (truck, trip) => setMoving({ tripId: trip.id, truckId: truck.id, days: 0 }),
    };
  });
  const actions = useMemo<RowActions>(
    () => ({
      onOpenTask: (...a) => latest.current.onOpenTask(...a),
      onOpenPlan: (...a) => latest.current.onOpenPlan(...a),
      onDeleteDraft: (...a) => latest.current.onDeleteDraft(...a),
      onTripMenu: (...a) => latest.current.onTripMenu(...a),
    }),
    [],
  );

  const [pulling, setPulling] = useState(false);
  const pull = async () => {
    setPulling(true);
    await Promise.all([refetch(), onRefresh()]);
    setPulling(false);
  };


  return (
    <View style={styles.root}>
      <View style={[styles.tools, { backgroundColor: c.card, borderBottomColor: c.border }]}>
        <Tool plain icon="chevron-back" label={t('planner.calendar.prev')} onPress={() => step(-1)} />
        <Text style={[styles.range, { color: c.foreground }]} numberOfLines={1}>
          {rangeLabel(shown.first, shown.last, shortMonth)}
        </Text>
        <Tool plain icon="chevron-forward" label={t('planner.calendar.next')} onPress={() => step(1)} />
        <Pressable
          onPress={goToday}
          hitSlop={{ top: 5, bottom: 5 }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.today, { borderColor: c.border, backgroundColor: pressed ? c.muted : 'transparent' }]}
        >
          <Text style={[styles.todayText, { color: c.foreground }]} numberOfLines={1}>
            {t('planner.calendar.today')}
          </Text>
        </Pressable>
        <View style={styles.fill}>
          {isFetching && !pulling ? <ActivityIndicator size="small" color={c.mutedForeground} /> : null}
        </View>
        <Tool icon="calendar-outline" label={t('planner.calendar.custom')} onPress={() => setPeriodOpen(true)} />
        <Tool
          icon={DENSITY_ICON[density]}
          label={`${t('planner.calendar.density.label')}: ${t(`planner.calendar.density.${density}`)}`}
          onPress={nextDensity}
        />
      </View>

      {!data && isError ? (
        <View style={styles.failed}>
          <Text style={[styles.failedText, { color: c.mutedForeground }]}>{t('planner.phone.loadFailed')}</Text>
          <Button kind="primary" icon="refresh" label={t('planner.phone.retry')} onPress={() => void refetch()} />
        </View>
      ) : isLoading ? (
        <ActivityIndicator color={c.primary} style={styles.spinner} />
      ) : (
        <>
          <View style={[styles.head, { backgroundColor: c.muted, borderBottomColor: c.border }]}>
            <View style={{ width: truckCol, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.border }} />
            <View style={styles.headDays}>
              <Animated.View style={{ width: total, transform: [{ translateX: Animated.multiply(scrollX, -1) }] }}>
                {drawnDays.map((d, i) => {
                  const on = !!previewSpan && previewSpan.first <= d && d <= previewSpan.last;
                  const isToday = d === today;
                  const color = on ? c.primaryForeground : isToday ? c.primary : c.mutedForeground;
                  return (
                    <View
                      key={d}
                      style={[
                        styles.headDay,
                        {
                          left: (d0 + i) * dayW,
                          width: dayW,
                          backgroundColor: on
                            ? c.primary
                            : isToday
                              ? `${c.primary}24`
                              : isShaded(d)
                                ? `${c.foreground}0D`
                                : 'transparent',
                        },
                      ]}
                    >
                      {density === 'overview' ? (
                        <>
                          <Text style={[styles.headSmall, { color }]}>{weekday(d)}</Text>
                          <Text style={[styles.headSmall, { color, fontWeight: isToday ? '700' : '500' }]}>
                            {Number(d.slice(8))}
                          </Text>
                        </>
                      ) : (
                        <Text style={[styles.headText, { color, fontWeight: isToday || on ? '700' : '500' }]} numberOfLines={1}>
                          {weekday(d)} {density === 'full' ? `${d.slice(8)}.${d.slice(5, 7)}` : Number(d.slice(8))}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </Animated.View>
            </View>
          </View>

          <View style={styles.root} onLayout={(e) => setBodyH(e.nativeEvent.layout.height)}>
            <InsetScrollView
              insetIOS
              bottomGap={Spacing.lg}
              scrollEventThrottle={64}
              onScroll={(e) => setRowBlock(Math.max(0, Math.floor(e.nativeEvent.contentOffset.y / ROW_BLOCK)))}
              refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} tintColor={c.primary} />}
            >
              <View style={[styles.grid, { height: items.height, backgroundColor: c.card }]}>
                <View style={{ width: truckCol, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: c.border }}>
                  {visible.map((i) =>
                    i.kind === 'truck' ? (
                      <TruckCell key={i.key} truck={i.truck} density={density} now={now} top={i.y} height={i.h} />
                    ) : null,
                  )}
                </View>
                <Animated.ScrollView
                  ref={scroller}
                  horizontal
                  style={styles.days}
                  contentContainerStyle={{ width: total, height: items.height }}
                  showsHorizontalScrollIndicator={false}
                  nestedScrollEnabled
                  scrollEventThrottle={16}
                  onScroll={follow}
                  onScrollBeginDrag={() => {
                    goal.current = null;
                  }}
                  onScrollEndDrag={onDragEnd}
                  onMomentumScrollEnd={onSettled}
                  // The new width is laid out only now: Android ignores an earlier jump past the old one.
                  onContentSizeChange={jump}
                >
                  {drawnDays.map((d, i) =>
                    isShaded(d) || (density === 'overview' && isWeekend(d)) ? (
                      <View
                        key={d}
                        pointerEvents="none"
                        style={[
                          styles.stripe,
                          {
                            left: (d0 + i) * dayW,
                            width: dayW,
                            backgroundColor: `${c.foreground}${density === 'overview' && isWeekend(d) ? '1A' : '0A'}`,
                          },
                        ]}
                      />
                    ) : null,
                  )}
                  {visible.map((i) =>
                    i.kind === 'truck' ? (
                      <View key={i.key} style={[styles.row, { top: i.y, height: i.h, width: total }]}>
                        <CalendarTruckRow
                          truck={i.truck}
                          row={i.row}
                          height={i.h}
                          dayW={dayW}
                          density={density}
                          d0={d0}
                          d1={d1}
                          scrollX={scrollX}
                          room={room}
                          today={today}
                          canPlan={canPlan(i.truck)}
                          actions={actions}
                        />
                      </View>
                    ) : null,
                  )}
                </Animated.ScrollView>
                {/* A manager's line goes across both, over the scrolling days. */}
                {visible.map((i) =>
                  i.kind === 'group' ? (
                    <GroupRow
                      key={i.key}
                      group={i.group}
                      mine={i.group.id === groupsFor}
                      open={!folded.has(i.group.id)}
                      top={i.y}
                      onToggle={() => fold(i.group.id)}
                    />
                  ) : null,
                )}
              </View>
            </InsetScrollView>
          </View>
        </>
      )}

      {periodOpen ? (
        <PeriodSheet
          value={span}
          shown={shown}
          onPick={reset}
          onCustom={(start, n) => {
            setCustomDays(n);
            show('custom', start, n, start);
          }}
          onClose={() => setPeriodOpen(false)}
        />
      ) : null}
      {moving && movingTrip && movingTruck ? (
        <MoveTripSheet
          trip={movingTrip}
          truck={movingTruck}
          days={moving.days}
          canShift={canPlan(movingTruck)}
          sending={shift.isPending}
          onDays={(n) => setMoving({ ...moving, days: n })}
          onSend={() => void sendShift(movingTrip, moving.days)}
          onReassign={() => {
            setMoving(null);
            afterSheet(() => onReassign(movingTruck, movingTrip));
          }}
          onOpenTask={() => {
            setMoving(null);
            onOpenTask(movingTruck, movingTrip.id);
          }}
          onClose={() => {
            if (!sending.current) setMoving(null);
          }}
        />
      ) : null}
    </View>
  );
}

function Tool({
  icon,
  label,
  plain,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  /** No frame. */
  plain?: boolean;
  onPress: () => void;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.tool,
        plain ? null : { borderWidth: 1, borderColor: c.border },
        { backgroundColor: pressed ? c.muted : 'transparent' },
      ]}
    >
      <Ionicons name={icon} size={plain ? 20 : 18} color={c.foreground} />
    </Pressable>
  );
}

function TruckCell({
  truck,
  density,
  now,
  top,
  height,
}: {
  truck: BoardTruck;
  density: Density;
  now: string;
  top: number;
  height: number;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const box = [styles.truck, { top, height, borderBottomColor: c.border }];
  if (density === 'full') {
    return (
      <View style={[...box, styles.truckFull]}>
        <LicensePlate plate={truck.plate} small />
        <Text style={[styles.driver, { color: c.mutedForeground }]} numberOfLines={2}>
          {truck.driver ? fullName(truck.driver) : t('planner.noDriver')}
        </Text>
        <IdleTag truck={truck} now={now} />
      </View>
    );
  }
  const hours = idleHours(truck, now);
  return (
    <View
      accessible
      accessibilityLabel={[
        truck.plate,
        truck.driver ? fullName(truck.driver) : t('planner.noDriver'),
        hours !== null && t('planner.idleFor', { hours }),
      ]
        .filter(Boolean)
        .join(', ')}
      style={[...box, styles.truckSmall]}
    >
      {density === 'compact' ? (
        <LicensePlate plate={truck.plate} small />
      ) : (
        <Text style={[styles.plate, { color: c.foreground }]} numberOfLines={1}>
          {truck.plate}
        </Text>
      )}
      {hours !== null ? <Ionicons name="time-outline" size={14} color={amber(scheme).fg} /> : null}
    </View>
  );
}

/** A manager's name over their trucks, with what needs an eye; folds the group. */
function GroupRow({
  group,
  mine,
  open,
  top,
  onToggle,
}: {
  group: ManagerGroup;
  mine: boolean;
  open: boolean;
  top: number;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      style={[styles.group, { top, backgroundColor: c.muted, borderBottomColor: c.border }]}
    >
      <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={c.mutedForeground} />
      <Text style={[styles.groupName, { color: c.foreground }]} numberOfLines={1}>
        {group.name ?? t(mine ? 'planner.team.me' : 'planner.team.none')}
      </Text>
      <Text style={[styles.groupCount, { color: c.mutedForeground }]}>
        {t('planner.team.trucks', { count: group.trucks.length })}
      </Text>
      <StatTags trucks={group.trucks} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1, alignItems: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: Spacing.sm, paddingVertical: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  tool: { minWidth: 36, height: 36, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  range: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 1 },
  today: { height: 36, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 9, justifyContent: 'center' },
  todayText: { fontSize: 13, fontWeight: '600' },
  spinner: { paddingVertical: Spacing.xl * 2 },
  failed: { alignItems: 'center', gap: Spacing.lg, padding: Spacing.xl },
  failedText: { fontSize: 15, textAlign: 'center' },
  head: { flexDirection: 'row', height: 34, borderBottomWidth: StyleSheet.hairlineWidth },
  headDays: { flex: 1, overflow: 'hidden' },
  headDay: { position: 'absolute', top: 0, height: 34, alignItems: 'center', justifyContent: 'center' },
  headText: { fontSize: 12 },
  headSmall: { fontSize: 10.5, lineHeight: 13 },
  grid: { flexDirection: 'row' },
  days: { flex: 1 },
  stripe: { position: 'absolute', top: 0, bottom: 0 },
  row: { position: 'absolute', left: 0 },
  truck: { position: 'absolute', left: 0, right: 0, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  truckFull: { justifyContent: 'center', alignItems: 'flex-start', gap: 5, paddingHorizontal: 6 },
  truckSmall: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, paddingHorizontal: 6 },
  plate: { fontSize: 12, fontWeight: '700', flexShrink: 1 },
  driver: { fontSize: 11.5 },
  group: { position: 'absolute', left: 0, right: 0, height: GROUP_H, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  groupName: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  groupCount: { fontSize: 12 },
});
