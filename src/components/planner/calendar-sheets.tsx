import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Pressable,
  // eslint-disable-next-line no-restricted-imports -- height-capped content of a sheet; the sheet pads past the nav bar
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button, Labelled } from '@/components/planner/form-parts';
import { Sheet, SheetCaption, SheetDivider, SheetItem } from '@/components/planner/sheet';
import { WhenPicker } from '@/components/planner/time-field';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { BoardTruck } from '@/lib/planner';
import { isQueued, periodDays, shiftTrip, type CalendarTrip } from '@/lib/planner-calendar';
import { dateChanges } from '@/lib/shift-trip';
import { stopLabel } from '@/lib/stop-types';

/** The most days loaded at once (the server's limit too). */
export const MAX_DAYS = 126;

export type Span = 'queue' | 7 | 14 | 30 | 'custom';

const dots = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

/** How many days the calendar covers: ready ones at once, or any from–to. */
export function PeriodSheet({
  value,
  shown,
  onPick,
  onCustom,
  onClose,
}: {
  value: Span;
  /** The days on screen: what "from – to" starts with. */
  shown: { first: string; last: string };
  onPick: (span: Exclude<Span, 'custom'>) => void;
  onCustom: (from: string, days: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [from, setFrom] = useState(shown.first);
  const [to, setTo] = useState(shown.last);
  const [picking, setPicking] = useState<'from' | 'to' | null>(null);
  const days = periodDays(from, to, MAX_DAYS);
  const field = (which: 'from' | 'to', label: string, date: string) => (
    <View style={styles.fill}>
      <Labelled label={label}>
        <Pressable
          onPress={() => setPicking(which)}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${dots(date)}`}
          style={[styles.date, { borderColor: c.border, backgroundColor: c.card }]}
        >
          <Text style={[styles.dateText, { color: c.foreground }]}>{dots(date)}</Text>
          <Ionicons name="calendar-outline" size={17} color={c.mutedForeground} />
        </Pressable>
      </Labelled>
    </View>
  );
  return (
    <Sheet open onClose={onClose} title={t('planner.calendar.custom')}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
        {(['queue', 7, 14, 30] as const).map((x) => (
          <SheetItem
            key={x}
            left={<Ionicons name="calendar-outline" size={20} color={c.mutedForeground} />}
            title={x === 'queue' ? t('planner.calendar.toQueueEnd') : t('planner.calendar.days', { count: x })}
            sub={x === 'queue' ? t('planner.phone.queueEndHint') : undefined}
            right={x === value ? <Ionicons name="checkmark" size={20} color={c.primary} /> : null}
            selected={x === value}
            onPress={() => {
              onPick(x);
              onClose();
            }}
          />
        ))}
        <SheetDivider />
        <SheetCaption>{t('planner.phone.ownPeriod')}</SheetCaption>
        <View style={styles.row}>
          {field('from', t('planner.calendar.customFrom'), from)}
          {field('to', t('planner.calendar.customTo'), to)}
        </View>
        {days ? null : (
          <Text accessibilityRole="alert" style={[styles.error, { color: c.destructive }]}>
            {t('planner.calendar.customError', { max: MAX_DAYS })}
          </Text>
        )}
        <Button
          kind="primary"
          label={t('planner.calendar.customApply')}
          disabled={!days}
          onPress={() => {
            if (!days) return;
            onCustom(from, days);
            onClose();
          }}
        />
      </ScrollView>
      {picking ? (
        <WhenPicker
          key={picking}
          mode="date"
          value={picking === 'from' ? from : to}
          title={t(picking === 'from' ? 'planner.calendar.customFrom' : 'planner.calendar.customTo')}
          onPick={picking === 'from' ? setFrom : setTo}
          onClose={() => setPicking(null)}
        />
      ) : null}
    </Sheet>
  );
}

/**
 * Long press on a trip, in place of the web's dragging: other dates (the
 * calendar behind already shows them), another truck, or the task itself.
 */
export function MoveTripSheet({
  trip,
  truck,
  days,
  canShift,
  sending,
  onDays,
  onSend,
  onReassign,
  onOpenTask,
  onClose,
}: {
  trip: CalendarTrip;
  truck: BoardTruck;
  /** Moved by so many days so far. */
  days: number;
  canShift: boolean;
  sending: boolean;
  onDays: (days: number) => void;
  onSend: () => void;
  onReassign: () => void;
  onOpenTask: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const moved = shiftTrip(trip, days);
  const can = (n: number) => !sending && Math.abs(n) <= 366 && (n === 0 || !!shiftTrip(trip, n));
  // A stop already done keeps its date; a trip with none left can't move at all.
  const movable = canShift && (!!shiftTrip(trip, 1) || !!shiftTrip(trip, -1));
  const step = (dir: -1 | 1, label: string) => (
    <Pressable
      onPress={() => onDays(days + dir)}
      disabled={!can(days + dir)}
      accessibilityRole="button"
      accessibilityState={{ disabled: !can(days + dir) }}
      style={({ pressed }) => [
        styles.step,
        { borderColor: c.border, backgroundColor: pressed ? c.muted : c.card, opacity: can(days + dir) ? 1 : 0.4 },
      ]}
    >
      {dir < 0 ? <Ionicons name="chevron-back" size={16} color={c.foreground} /> : null}
      <Text style={[styles.stepText, { color: c.foreground }]}>{label}</Text>
      {dir > 0 ? <Ionicons name="chevron-forward" size={16} color={c.foreground} /> : null}
    </Pressable>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={trip.title}
      sub={`${truck.plate} · ${isQueued(trip) ? t('planner.calendar.queued') : t(`tripStatus.${trip.status}`)}`}
    >
      <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
        {movable ? (
          <>
            <SheetCaption>{t('planner.phone.otherDates')}</SheetCaption>
            <View style={styles.steps}>
              {step(-1, t('planner.phone.earlier'))}
              <Text accessibilityLiveRegion="polite" style={[styles.shift, { color: c.foreground }]}>
                {t('planner.phone.shiftDays', { count: Math.abs(days), sign: days > 0 ? '+' : days < 0 ? '−' : '' })}
              </Text>
              {step(1, t('planner.phone.later'))}
            </View>
            {moved ? (
              <>
                <View style={[styles.changes, { backgroundColor: c.muted }]}>
                  {dateChanges(trip, moved).map((x) => (
                    <Text key={x.id} style={[styles.change, { color: c.foreground }]}>
                      {stopLabel(x, t)}: {x.from} → <Text style={styles.bold}>{x.to}</Text>
                    </Text>
                  ))}
                  <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('planner.shift.note')}</Text>
                </View>
                <Button
                  kind="primary"
                  label={t('planner.shift.confirm')}
                  disabled={sending}
                  busy={sending ? <ActivityIndicator size="small" color={c.primaryForeground} /> : null}
                  onPress={onSend}
                />
              </>
            ) : null}
            <SheetDivider />
          </>
        ) : null}
        <SheetItem
          left={<Ionicons name="swap-horizontal" size={20} color={c.mutedForeground} />}
          title={t('planner.phone.giveTrip')}
          disabled={sending}
          onPress={onReassign}
        />
        <SheetItem
          left={<Ionicons name="create-outline" size={20} color={c.mutedForeground} />}
          title={t('planner.phone.openTask')}
          disabled={sending}
          onPress={onOpenTask}
        />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  list: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: 10 },
  date: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 46, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md },
  dateText: { fontSize: 15, fontVariant: ['tabular-nums'] },
  error: { fontSize: 13 },
  steps: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  step: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 46, minWidth: 104, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.sm },
  stepText: { fontSize: 15, fontWeight: '600' },
  shift: { fontSize: 17, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  changes: { borderRadius: Radius.lg, paddingVertical: 11, paddingHorizontal: 13, gap: 3 },
  change: { fontSize: 14, lineHeight: 20 },
  bold: { fontWeight: '700' },
  hint: { fontSize: 13, lineHeight: 18, marginTop: 3 },
});
