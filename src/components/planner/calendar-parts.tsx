import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { amber, green } from '@/components/planner/tones';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { bodySegments, cellLines, LAYOUT, LINE, type Density } from '@/lib/calendar-layout';
import type { BoardTruck } from '@/lib/planner';
import {
  barStops,
  isQueued,
  tripProgress,
  type CalendarCell,
  type CalendarChip,
  type CalendarRow,
  type CalendarTrip,
  type PackedBar,
  type StopKind,
} from '@/lib/planner-calendar';

const HATCH = require('../../assets/images/planner/hatch.png');

type Scheme = 'light' | 'dark';

/** Trip colours, the web's: frame and tint (see-through, so the day stripes show). */
const TONES: Record<Scheme, { line: string; tint: string }[]> = {
  light: [
    { line: '#2563EB', tint: 'rgba(37,99,235,0.07)' },
    { line: '#7C3AED', tint: 'rgba(124,58,237,0.07)' },
    { line: '#0D9488', tint: 'rgba(13,148,136,0.07)' },
    { line: '#DB2777', tint: 'rgba(219,39,119,0.07)' },
  ],
  dark: [
    { line: '#60A5FA', tint: 'rgba(59,130,246,0.14)' },
    { line: '#A78BFA', tint: 'rgba(139,92,246,0.14)' },
    { line: '#2DD4BF', tint: 'rgba(20,184,166,0.14)' },
    { line: '#F472B6', tint: 'rgba(236,72,153,0.14)' },
  ],
};

const STOP: Record<StopKind, { icon: keyof typeof Ionicons.glyphMap; bg: string; fg: string }> = {
  loading: { icon: 'arrow-down', bg: '#15803D', fg: '#FFFFFF' },
  customs: { icon: 'shield-checkmark', bg: '#C2410C', fg: '#FFFFFF' },
  waypoint: { icon: 'location', bg: '#FBBF24', fg: '#451A03' },
  unloading: { icon: 'arrow-up', bg: '#B91C1C', fg: '#FFFFFF' },
};

/** A stop as a coloured circle: green loading, red unloading, orange customs, yellow waypoint. */
export function StopDot({ kind, size = 15 }: { kind: StopKind; size?: number }) {
  const { icon, bg, fg } = STOP[kind];
  return (
    <View style={[styles.dot, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Ionicons name={icon} size={size * 0.7} color={fg} />
    </View>
  );
}

/** Far enough for a rounded corner to be out of sight. */
const PAST = 14;

/**
 * A trip's frame with some sides open. The border is whole and its open sides
 * are cut off: iOS draws a dashed border on all four sides or none.
 */
function Frame({
  color,
  tint,
  dashed,
  radius = 0,
  open,
}: {
  color: string;
  tint: string;
  dashed: boolean;
  radius?: number;
  open: { top?: boolean; right?: boolean; bottom?: boolean; left?: boolean };
}) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      <View
        style={[
          styles.abs,
          {
            top: open.top ? -PAST : 0,
            right: open.right ? -PAST : 0,
            bottom: open.bottom ? -PAST : 0,
            left: open.left ? -PAST : 0,
            borderWidth: 1.5,
            borderRadius: radius,
            borderColor: color,
            borderStyle: dashed ? 'dashed' : 'solid',
            backgroundColor: tint,
          },
        ]}
      />
    </View>
  );
}

export interface RowActions {
  onOpenTask: (truck: BoardTruck, tripId: string) => void;
  /** Long press on a trip that can still move. */
  onTripMenu: (truck: BoardTruck, trip: CalendarTrip) => void;
  onOpenPlan: (truck: BoardTruck, date: string) => void;
  onDeleteDraft: (truck: BoardTruck, date: string) => void;
}

/**
 * One truck's days: its trip frames and, in the detailed size, the day cells.
 * Everything is placed by number of days, and only the days from `d0` to `d1`
 * are drawn — a row can be four months long.
 */
export const CalendarTruckRow = memo(function CalendarTruckRow({
  truck,
  row,
  height,
  dayW,
  density,
  d0,
  d1,
  scrollX,
  room,
  today,
  canPlan,
  actions,
}: {
  truck: BoardTruck;
  row: CalendarRow;
  height: number;
  dayW: number;
  density: Density;
  d0: number;
  d1: number;
  /** How far the days are scrolled; titles of long trips stay in view by it. */
  scrollX: Animated.Value;
  /** Width of the days on screen. */
  room: number;
  today: string;
  canPlan: boolean;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const { lane: laneH, bar: barH } = LAYOUT[density];
  const lanesH = row.lanes * laneH;
  const full = density === 'full';
  const shown = (x0: number, x1: number) => x1 > d0 && x0 <= d1;
  const cells = row.cells.slice(d0, d1 + 1);
  const top = full ? 0 : (height - lanesH) / 2;

  return (
    <>
      {full
        ? cells.map((cell, i) =>
            !cell.bar && cell.chips.length === 0 ? (
              <Image
                key={cell.date}
                source={HATCH}
                resizeMode="repeat"
                style={[
                  styles.abs,
                  { left: (d0 + i) * dayW, top: 0, width: dayW, height },
                ]}
              />
            ) : null,
          )
        : null}
      {full
        ? bodySegments(row.cells)
            .filter((s) => shown(s.x0, s.x1))
            .map(({ bar, x0, x1 }) => {
              const tone = TONES[scheme][bar.tone];
              const first = x0 >= bar.start && Math.floor(x0) === bar.start && !bar.cutStart;
              const last = Math.ceil(x1) - 1 === bar.end && !bar.cutEnd;
              return (
                <View
                  key={`${bar.trip.id}:${x0}`}
                  pointerEvents="none"
                  style={[
                    styles.abs,
                    {
                      left: x0 * dayW + (first ? 2 : 0),
                      width: (x1 - x0) * dayW - (first ? 2 : 0) - (last ? 2 : 0),
                      top: lanesH,
                      height: height - lanesH - 3,
                    },
                  ]}
                >
                  <Frame
                    color={tone.line}
                    tint={tone.tint}
                    dashed={isQueued(bar.trip)}
                    open={{ top: true, left: !first, right: !last }}
                  />
                </View>
              );
            })
        : null}
      {full
        ? cells.map((cell, i) => (
            <DayCell
              // A free day is one field up to the row's top.
              key={cell.date}
              cell={cell}
              truck={truck}
              left={(d0 + i) * dayW}
              top={cell.bar ? lanesH : 0}
              width={dayW}
              height={cell.bar ? height - lanesH : height}
              today={cell.date === today}
              canPlan={canPlan}
              actions={actions}
            />
          ))
        : null}

      {row.bars
        .filter((p) => shown(p.x0, p.x1))
        .map((p) => (
          <TripBar
            key={p.bar.trip.id}
            packed={p}
            truck={truck}
            days={row.cells}
            top={top + p.lane * laneH + (full ? laneH - barH : (laneH - barH) / 2)}
            height={barH}
            joined={full && p.lane === row.lanes - 1}
            dayW={dayW}
            density={density}
            scrollX={scrollX}
            room={room}
            actions={actions}
          />
        ))}

      {/* The small sizes have no day cells: my notes sit in the corner of their day. */}
      {full
        ? null
        : cells.map((cell, i) =>
            cell.memo ? (
              <Pressable
                key={cell.date}
                onPress={() => actions.onOpenPlan(truck, cell.date)}
                disabled={!canPlan}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`${t('planner.memo.title')}: ${cell.memo}`}
                style={[styles.abs, styles.memoCorner, { left: (d0 + i + 1) * dayW - 15, backgroundColor: amber(scheme).bg }]}
              >
                <Ionicons name="document-text" size={10} color={amber(scheme).fg} />
              </Pressable>
            ) : null,
          )}
      <View style={[styles.abs, styles.line, { top: height - 1, left: d0 * dayW, width: (d1 - d0 + 1) * dayW, backgroundColor: c.border }]} />
    </>
  );
});

/** A trip's frame: tap opens its task, long press its menu. */
function TripBar({
  packed,
  truck,
  days,
  top,
  height,
  joined,
  dayW,
  density,
  scrollX,
  room,
  actions,
}: {
  packed: PackedBar;
  truck: BoardTruck;
  days: CalendarCell[];
  top: number;
  height: number;
  /** The day cells go on right under it. */
  joined: boolean;
  dayW: number;
  density: Density;
  scrollX: Animated.Value;
  room: number;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const { bar, x0, x1 } = packed;
  const { trip } = bar;
  const tone = TONES[scheme][bar.tone];
  const queued = isQueued(trip);
  const pct = tripProgress(trip);
  const gap = density === 'full' ? 2 : 1;
  const left = x0 * dayW + (bar.cutStart ? 0 : gap);
  const width = (x1 - x0) * dayW - (bar.cutStart ? 0 : gap) - (bar.cutEnd ? 0 : gap);
  const movable = trip.status !== 'DELIVERED';
  const radius = density === 'full' ? 9 : 7;

  // A long trip's title follows the days, up to the trip's end.
  const slack = width - Math.min(width, 130);
  const follow =
    slack > 0
      ? scrollX.interpolate({ inputRange: [left, left + slack], outputRange: [0, slack], extrapolate: 'clamp' })
      : 0;

  return (
    <Pressable
      onPress={() => actions.onOpenTask(truck, trip.id)}
      onLongPress={movable ? () => actions.onTripMenu(truck, trip) : undefined}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={`${truck.plate}, ${trip.title}, ${t(`tripStatus.${trip.status}`)}, ${queued ? t('planner.calendar.queued') : `${pct}%`}`}
      accessibilityActions={movable ? [{ name: 'longpress', label: t('planner.phone.moveTrip') }] : undefined}
      onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && actions.onTripMenu(truck, trip)}
      style={({ pressed }) => [
        styles.abs,
        styles.bar,
        {
          left,
          width,
          top,
          height,
          opacity: pressed ? 0.6 : 1,
        },
      ]}
    >
      <Frame
        color={tone.line}
        tint={tone.tint}
        dashed={queued}
        radius={radius}
        open={{ bottom: joined, left: bar.cutStart, right: bar.cutEnd }}
      />
      {density === 'overview' ? (
        <>
          {queued ? null : (
            <View style={[styles.fillBar, { width: `${pct}%`, backgroundColor: tone.line }]} />
          )}
          {barStops(packed, days.map((d) => d.date))
            .filter((s) => s.kind === 'loading' || s.kind === 'unloading')
            .map((s) => (
              <View key={s.id} style={[styles.abs, { left: (s.x - x0) * dayW - gap - 8, top: (height - 3 - 14) / 2 }]}>
                <StopDot kind={s.kind} size={14} />
              </View>
            ))}
        </>
      ) : (
        <>
          <Animated.View
            style={[styles.barTitle, { maxWidth: Math.min(width, room) - 4, transform: [{ translateX: follow }] }]}
          >
            <Text style={[styles.title, { color: c.foreground }]} numberOfLines={1}>
              {trip.title}
              {trip.orderNumber && density === 'full' && x1 - x0 > 2 ? (
                <Text style={[styles.order, { color: c.mutedForeground }]}> № {trip.orderNumber}</Text>
              ) : null}
            </Text>
            {/* In a narrow bar the title matters more; the line below shows the way. */}
            {width >= 88 ? (
              <Text numberOfLines={1} style={[styles.pct, { color: queued ? c.mutedForeground : tone.line }]}>
                {queued ? (width >= 130 ? t('planner.calendar.queued') : '') : `${pct}%`}
              </Text>
            ) : null}
          </Animated.View>
          {queued ? null : (
            <View style={[styles.track, { backgroundColor: `${tone.line}2E` }]}>
              <View style={[styles.done, { width: `${pct}%`, backgroundColor: tone.line }]} />
            </View>
          )}
        </>
      )}
    </Pressable>
  );
}

/** One day of the detailed size: its stops, the plan's state, my note. The lines match `cellLines`. */
function DayCell({
  cell,
  truck,
  left,
  top,
  width,
  height,
  today,
  canPlan,
  actions,
}: {
  cell: CalendarCell;
  truck: BoardTruck;
  left: number;
  top: number;
  width: number;
  height: number;
  today: boolean;
  canPlan: boolean;
  actions: RowActions;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const { next, chips, plan, memo: note } = cell;
  const halves = next
    ? [chips.filter((x) => x.tripId !== next.trip.id), chips.filter((x) => x.tripId === next.trip.id)]
    : null;
  const line = (chip: CalendarChip, short = false) => (
    <View key={chip.stopId}>
      <View style={styles.chip}>
        <StopDot kind={chip.kind} size={short ? 12 : 14} />
        <Text style={[styles.text, short && styles.tight, { color: c.foreground }]} numberOfLines={1}>
          {chip.place}
        </Text>
      </View>
      {chip.time && !short ? (
        <Text style={[styles.time, { color: c.mutedForeground }]} numberOfLines={1}>
          {chip.time}
        </Text>
      ) : null}
    </View>
  );
  const label = [
    truck.plate,
    `${cell.date.slice(8)}.${cell.date.slice(5, 7)}`,
    ...chips.map((x) => `${t(`planner.calendar.legend.${x.kind}`)} ${x.place} ${x.time}`),
    cell.transit && t('planner.calendar.transit'),
    plan && t(plan === 'sent' ? 'planner.calendar.planSent' : 'planner.calendar.planDraft'),
    note,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      <Pressable
        disabled={!canPlan}
        onPress={() => actions.onOpenPlan(truck, cell.date)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={canPlan ? t('planner.phone.openPlan') : undefined}
        style={({ pressed }) => [
          styles.abs,
          styles.cell,
          {
            left,
            top,
            width,
            height,
            borderRightColor: c.border,
            backgroundColor: pressed ? c.muted : today && !cell.bar ? `${c.primary}0D` : 'transparent',
          },
        ]}
      >
        {halves ? (
          <View style={styles.halves}>
            {halves.map((list, i) => (
              <View key={i} style={styles.half}>
                {list.map((chip) => line(chip, true))}
              </View>
            ))}
          </View>
        ) : (
          chips.map((chip) => line(chip))
        )}
        {cell.transit ? (
          <Text style={[styles.text, { color: c.mutedForeground }]} numberOfLines={1}>
            → {t('planner.calendar.transit')}
          </Text>
        ) : null}
        {plan ? (
          <Text
            style={[styles.text, styles.strong, { color: plan === 'sent' ? green(scheme).fg : amber(scheme).fg }]}
            numberOfLines={1}
          >
            {plan === 'sent' ? `✓ ${t('planner.calendar.planSent')}` : t('planner.calendar.planDraft')}
          </Text>
        ) : cell.bar && canPlan ? (
          <Text style={[styles.text, { color: c.primary }]} numberOfLines={1}>
            + {t('planner.calendar.planAdd')}
          </Text>
        ) : null}
        {note ? (
          <View style={[styles.note, { backgroundColor: amber(scheme).bg }]}>
            <Ionicons name="document-text-outline" size={11} color={amber(scheme).fg} />
            <Text style={[styles.noteText, { color: amber(scheme).fg }]} numberOfLines={1}>
              {note.replace(/\s+/g, ' ')}
            </Text>
          </View>
        ) : null}
      </Pressable>
      {plan === 'draft' && canPlan ? (
        <Pressable
          onPress={() => actions.onDeleteDraft(truck, cell.date)}
          accessibilityRole="button"
          accessibilityLabel={t('planner.calendar.deleteDraft')}
          hitSlop={{ top: 6, bottom: 6, left: 4, right: 2 }}
          style={[
            styles.abs,
            styles.bin,
            // On the plan's line.
            { left: left + width - 28, top: top + LINE * (cellLines(cell, canPlan) - (note ? 2 : 1)) },
          ]}
        >
          <Ionicons name="trash-outline" size={15} color={c.mutedForeground} />
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute' },
  dot: { alignItems: 'center', justifyContent: 'center' },
  line: { height: StyleSheet.hairlineWidth },
  clip: { overflow: 'hidden' },
  bar: { overflow: 'hidden', justifyContent: 'center' },
  barTitle: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5, paddingHorizontal: 6 },
  title: { fontSize: 12.5, fontWeight: '700', flexShrink: 1 },
  order: { fontWeight: '400' },
  pct: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'], flexShrink: 0 },
  track: { position: 'absolute', left: 6, right: 6, bottom: 3, height: 3, borderRadius: 2 },
  done: { height: 3, borderRadius: 2 },
  fillBar: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.35 },
  cell: { paddingHorizontal: 5, paddingVertical: 5, borderRightWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: LINE },
  text: { fontSize: 12, lineHeight: LINE, flexShrink: 1 },
  tight: { fontSize: 10.5, letterSpacing: -0.3 },
  time: { fontSize: 11.5, lineHeight: LINE, marginLeft: 18 },
  strong: { fontWeight: '600' },
  halves: { flexDirection: 'row', gap: 4 },
  half: { flex: 1, minWidth: 0 },
  note: { flexDirection: 'row', alignItems: 'center', gap: 3, height: LINE, borderRadius: 4, paddingHorizontal: 3 },
  noteText: { fontSize: 11, flexShrink: 1 },
  bin: { width: 28, height: 27, alignItems: 'center', justifyContent: 'center' },
  memoCorner: { top: 1, width: 14, height: 14, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
});
