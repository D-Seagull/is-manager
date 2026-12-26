import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InsetKeyboardScrollView, InsetScrollView } from '@/components/inset-list';
import { Button, Input, Labelled } from '@/components/planner/form-parts';
import { ParkingMapModal } from '@/components/planner/map/parking-map-modal';
import { ParkingFields } from '@/components/planner/parking-fields';
import { Sheet, SheetItem } from '@/components/planner/sheet';
import { TimeField, WhenPicker } from '@/components/planner/time-field';
import { amber, green } from '@/components/planner/tones';
import { TruckMemo } from '@/components/planner/truck-memo';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useDayPlan, useDeleteDayPlanDraft, useMarkDayPlanSent, useSaveDayPlan } from '@/hooks/use-planner';
import { shortDay } from '@/hooks/use-planner-when';
import {
  addDays,
  arrivalStops,
  composeDayPlanMessage,
  crossingsOnDate,
  draftFromPlan,
  emptyParking,
  filledParkings,
  hoursOnDate,
  isEmptyDraft,
  MAX_PARKINGS,
  PAUSE_HOURS,
  type DayPlan,
  type DayPlanDraft,
  type ParkingDraft,
} from '@/lib/day-plan';
import { formatDate, formatDateTime } from '@/lib/format-date';
import { bottomBarPadding } from '@/lib/insets';
import { enqueueMessage } from '@/lib/outbox';
import type { BoardTruck } from '@/lib/planner';
import { addParking, inPlan, parseCoords, removeParkingAt } from '@/lib/road-places';
import { stopColor, stopLabel } from '@/lib/stop-types';
import type { TripStop } from '@/lib/types';
import { useUser } from '@/store/auth';

/** The server's limit for a reference. */
const REF_MAX = 120;

/**
 * "План на день": pick the day, fill the plan, see the driver's message, save
 * or send it — the web tab (is-fleet-frontend day-plan-tab.tsx) on a phone.
 */
export function DayPlanTab({
  truck,
  today,
  initialDate,
  stops,
  withParkings,
}: {
  truck: BoardTruck;
  /** "YYYY-MM-DD", the board's wall clock. */
  today: string;
  /** The day picked in the calendar; today otherwise. */
  initialDate?: string;
  /** Stops of the truck's current trip, in order. */
  stops: TripStop[];
  /** Picked on the planner's map: goes into the form right away. */
  withParkings?: ParkingDraft[];
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [date, setDate] = useState(initialDate ?? today);
  const [picking, setPicking] = useState(false);
  /** The picked parkings went into a saved plan: another day must not get them again. */
  const [picksUsed, setPicksUsed] = useState(false);
  const { data: plan, isLoading, isError, refetch } = useDayPlan(truck.id, date);

  const days = [0, 1, 2].map((n) => addDays(today, n));
  const other = !days.includes(date);
  const dayName = (d: string, i: number) => {
    // The date alone after the word: all four fit in one row.
    if (i < 2) return `${t(i ? 'planner.dayPlan.tomorrow' : 'planner.dayPlan.today')}, ${Number(d.slice(8))}`;
    const name = formatDate(`${d}T12:00:00`, { weekday: 'short', day: 'numeric' });
    return name.charAt(0).toUpperCase() + name.slice(1);
  };
  const pill = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[
        styles.day,
        { borderColor: on ? c.primary : c.border, backgroundColor: on ? c.primary : c.card },
      ]}
    >
      <Text style={[styles.dayText, { color: on ? c.primaryForeground : c.foreground }]}>{label}</Text>
    </Pressable>
  );

  const top = (
    <>
      <View style={styles.days}>
        {days.map((d, i) => pill(d, dayName(d, i), d === date, () => setDate(d)))}
        {pill('other', other ? shortDay(date) : t('planner.dayPlan.date'), other, () => setPicking(true))}
      </View>
      <TruckMemo key={`${truck.id}:${date}`} truckId={truck.id} date={date} />
    </>
  );

  return (
    <View style={styles.root}>
      {plan === undefined ? (
        <InsetKeyboardScrollView contentContainerStyle={styles.form}>
          {top}
          {isLoading || !isError ? (
            <ActivityIndicator color={c.primary} style={styles.spinner} />
          ) : (
            <Button label={t('planner.phone.retry')} icon="refresh" onPress={() => void refetch()} />
          )}
        </InsetKeyboardScrollView>
      ) : (
        <DayPlanForm
          key={date}
          top={top}
          truck={truck}
          date={date}
          plan={plan}
          stops={stops}
          withParkings={picksUsed ? undefined : withParkings}
          onKeep={() => setPicksUsed(true)}
        />
      )}
      {picking ? (
        <WhenPicker
          mode="date"
          value={date}
          title={t('planner.dayPlan.date')}
          onPick={setDate}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}

function DayPlanForm({
  top,
  truck,
  date,
  plan,
  stops,
  withParkings,
  onKeep,
}: {
  /** The day pills and the note, which scroll with the form. */
  top: React.ReactNode;
  truck: BoardTruck;
  date: string;
  plan: DayPlan | null;
  stops: TripStop[];
  withParkings?: ParkingDraft[];
  /** Before the form is saved or deleted. */
  onKeep: () => void;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const insets = useSafeAreaInsets();
  const me = useUser();
  const [draft, setDraft] = useState<DayPlanDraft>(() => {
    const d = draftFromPlan(plan);
    return { ...d, parkings: (withParkings ?? []).reduce(addParking, d.parkings) };
  });
  /** Picked on the map, but the plan already had others. */
  const [leftOut] = useState(
    () =>
      (withParkings ?? []).filter((p) => {
        const at = parseCoords(p.coords);
        return at && !inPlan({ lat: at[0], lng: at[1] }, draft.parkings);
      }).length,
  );
  const [mapOpen, setMapOpen] = useState(false);
  // A plan changed elsewhere replaces the form only while nothing is typed in it.
  // (Not a new `key`: my own first save must not remount a form that is sending.)
  const [seed, setSeed] = useState(plan);
  if (seed !== plan) {
    setSeed(plan);
    if (JSON.stringify(draft) === JSON.stringify(draftFromPlan(seed))) setDraft(draftFromPlan(plan));
  }
  const set = (patch: Partial<DayPlanDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const [stopsOpen, setStopsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  /** "План збережено" over the buttons for a moment. */
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 4000);
    return () => clearTimeout(timer);
  }, [note]);

  const savePlan = useSaveDayPlan();
  const markSent = useMarkDayPlanSent();
  const deleteDraft = useDeleteDayPlanDraft();
  const hasDraft = !!plan && !plan.sentAt && !isEmptyDraft(draftFromPlan(plan));

  const heading = (s: Pick<TripStop, 'type' | 'name'>) => stopLabel(s, t);
  const dayLabel = shortDay(date);
  const message = composeDayPlanMessage(draft, {
    date,
    dayLabel,
    stops,
    heading,
    t: (key, values) => t(`planner.dayPlan.msg.${key}`, values ?? {}),
  });
  const [messageTitle, ...messageLines] = message.split('\n');
  const empty = isEmptyDraft(draft);
  // The trip chat only when I run that trip; otherwise a direct message.
  const viaTrip = !!truck.trip && !!me && truck.trip.managerId === me.id;

  const destinations = arrivalStops(stops);
  const stop = stops.find((s) => s.id === draft.arrivalStopId);
  const stopHours = stop ? hoursOnDate(stop, date) : null;
  const crossings = crossingsOnDate(stops, date);
  const refFromOrder = !!stop?.ref && draft.ref.trim() === stop.ref.slice(0, REF_MAX);

  // Alarm: a time on the plan's day ("YYYY-MM-DDTHH:mm" in the draft).
  const alarmTime = draft.alarmAt ? draft.alarmAt.slice(11, 16) : '';
  const setAlarm = (on: boolean, time = alarmTime || '06:00') => set({ alarmAt: on ? `${date}T${time}` : '' });

  const pickStop = (next: TripStop | null) => {
    const prevRef = stop?.ref?.slice(0, REF_MAX) ?? '';
    set({
      arrivalStopId: next?.id ?? null,
      // The order's reference comes with the stop, unless one was typed by hand.
      ...(next?.ref && (!draft.ref.trim() || draft.ref.trim() === prevRef) ? { ref: next.ref.slice(0, REF_MAX) } : {}),
    });
    setStopsOpen(false);
  };

  const payload = () => {
    const [first, ...more] = filledParkings(draft).map((p) => ({
      name: p.name || null,
      address: p.address || null,
      coords: p.coords || null,
      guarded: p.guarded,
    }));
    return {
      truckId: truck.id,
      date,
      parkingName: first?.name ?? null,
      parkingAddress: first?.address ?? null,
      parkingCoords: first?.coords ?? null,
      parkingGuarded: first?.guarded ?? false,
      moreParkings: more,
      pauseHours: draft.pauseHours,
      arrivalTime: draft.arrivalTime || null,
      arrivalStopId: draft.arrivalStopId,
      ref: draft.ref.trim() || null,
      info: draft.info.trim() || null,
      alarmAt: draft.alarmAt ? new Date(draft.alarmAt).toISOString() : null,
    };
  };

  async function run(job: () => Promise<string>, failed: string) {
    if (busy) return;
    onKeep();
    setBusy(true);
    setNote(null);
    try {
      setNote(await job());
    } catch {
      Alert.alert(failed);
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      await savePlan.mutateAsync(payload());
      return t('planner.dayPlan.saved');
    }, t('planner.dayPlan.failed'));

  const send = () => {
    const driverId = truck.driver?.id;
    if (!driverId || empty) return;
    void run(async () => {
      const saved = await savePlan.mutateAsync(payload());
      enqueueMessage(
        viaTrip && truck.trip
          ? { kind: 'trip', scopeId: truck.trip.id, content: message }
          : { kind: 'dm', scopeId: driverId, content: message },
      );
      // The server replaces the plan's wake-up for the current driver.
      await markSent.mutateAsync({
        id: saved.id,
        alarmTime: draft.alarmAt || null,
        alarmTitle: t('planner.dayPlan.alarmTitle'),
        alarmNote:
          filledParkings(draft)
            .map((p) => p.name)
            .filter(Boolean)
            .join(' / ')
            .slice(0, 500) || undefined,
      });
      return t('planner.dayPlan.sentToast');
    }, t('planner.dayPlan.failed'));
  };

  const removeDraft = () =>
    Alert.alert(t('planner.dayPlan.deleteTitle'), `${truck.plate} · ${dayLabel}`, [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () =>
          void run(async () => {
            await deleteDraft.mutateAsync({ truckId: truck.id, date });
            // The row itself may stay (a hand-made "Запланована" mark): clear the form.
            setDraft(draftFromPlan(null));
            return t('planner.dayPlan.deleted');
          }, t('planner.dayPlan.deleteFailed')),
      },
    ]);

  return (
    <View style={styles.root}>
      <InsetKeyboardScrollView bottomGap={Spacing.lg} contentContainerStyle={styles.form}>
        {top}

        {/* Parkings to choose from */}
        {draft.parkings.map((p, i) => (
          <ParkingFields
            key={i}
            value={p}
            number={draft.parkings.length > 1 ? i + 1 : null}
            onChange={(patch) =>
              setDraft((d) => ({ ...d, parkings: d.parkings.map((k, n) => (n === i ? { ...k, ...patch } : k)) }))
            }
            onRemove={() => setDraft((d) => ({ ...d, parkings: d.parkings.filter((_, n) => n !== i) }))}
          />
        ))}
        <View style={styles.parkingButtons}>
          <Button icon="map-outline" label={t('planner.parkingMap.pick')} onPress={() => setMapOpen(true)} />
          {draft.parkings.length < MAX_PARKINGS ? (
            <Button
              kind="ghost"
              icon="add"
              label={t('planner.dayPlan.addParking')}
              onPress={() => setDraft((d) => ({ ...d, parkings: [...d.parkings, emptyParking()] }))}
            />
          ) : null}
        </View>
        {leftOut > 0 ? (
          <Text style={[styles.small, { color: amber(scheme).fg }]}>
            {t('planner.parkingMap.leftOut', { count: leftOut, max: MAX_PARKINGS })}
          </Text>
        ) : null}

        <Labelled label={t('planner.dayPlan.pause')}>
          <View style={styles.row}>
            {PAUSE_HOURS.map((h) => {
              const on = draft.pauseHours === h;
              return (
                <Pressable
                  key={h}
                  onPress={() => set({ pauseHours: on ? null : h })}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[
                    styles.pause,
                    { borderColor: on ? c.primary : c.border, backgroundColor: on ? `${c.primary}1F` : c.card },
                  ]}
                >
                  <Text style={[styles.pauseText, { color: on ? c.primary : c.foreground }]}>
                    {t('planner.dayPlan.hours', { hours: h })}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Labelled>

        <Labelled label={t('planner.dayPlan.arrival')}>
          <TimeField
            label={t('planner.dayPlan.arrival')}
            value={draft.arrivalTime}
            opensOn={stop?.windowStart ?? '08:00'}
            onChange={(arrivalTime) => set({ arrivalTime })}
            onClear={() => set({ arrivalTime: '' })}
          />
        </Labelled>

        <Labelled label={t('planner.dayPlan.arrivalStop')}>
          <Pressable
            onPress={() => setStopsOpen(true)}
            disabled={destinations.length === 0}
            accessibilityRole="button"
            accessibilityState={{ disabled: destinations.length === 0 }}
            style={[styles.select, { borderColor: c.border, backgroundColor: c.card }]}
          >
            <Text style={[styles.selectText, { color: stop ? c.foreground : c.mutedForeground }]} numberOfLines={2}>
              {stop
                ? [heading(stop), stop.address].filter(Boolean).join(' · ')
                : t(destinations.length ? 'planner.dayPlan.noStop' : 'planner.dayPlan.noTripStops')}
            </Text>
            {destinations.length ? <Ionicons name="chevron-down" size={17} color={c.mutedForeground} /> : null}
          </Pressable>
        </Labelled>

        <Labelled
          label={t('planner.dayPlan.ref')}
          right={
            refFromOrder ? (
              <Text style={[styles.fromOrder, { color: c.primary, backgroundColor: `${c.primary}1A` }]}>
                {t('planner.dayPlan.fromOrder')}
              </Text>
            ) : null
          }
        >
          <Input
            value={draft.ref}
            maxLength={REF_MAX}
            onChangeText={(ref) => set({ ref })}
            accessibilityLabel={t('planner.dayPlan.ref')}
            autoCorrect={false}
          />
        </Labelled>

        {/* What the order says about that day */}
        {stopHours || crossings.length > 0 ? (
          <View style={[styles.order, { borderColor: `${c.primary}44`, backgroundColor: `${c.primary}0D` }]}>
            <Text style={[styles.orderTitle, { color: c.primary }]}>{t('planner.dayPlan.fromOrder')}</Text>
            {stopHours ? (
              <Text style={[styles.text, { color: c.foreground }]}>
                <Text style={{ color: c.mutedForeground }}>{t('planner.dayPlan.workingHours')}: </Text>
                {formatDate(`${date}T12:00:00`, { weekday: 'short' })} {stopHours}
              </Text>
            ) : null}
            {crossings.map((s) => (
              <Text key={s.id} style={[styles.text, { color: c.foreground }]}>
                <Text style={{ color: c.mutedForeground }}>{heading(s)}: </Text>
                {[s.address, s.windowStart, s.ref ? t('planner.dayPlan.msg.booking', { ref: s.ref }) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            ))}
          </View>
        ) : null}

        <Labelled label={t('planner.dayPlan.info')}>
          <Input
            value={draft.info}
            maxLength={2000}
            onChangeText={(info) => set({ info })}
            placeholder={t('planner.dayPlan.infoPlaceholder')}
            accessibilityLabel={t('planner.dayPlan.info')}
            multiline
            style={styles.info}
          />
        </Labelled>

        <View style={styles.alarm}>
          <Switch
            value={!!draft.alarmAt}
            onValueChange={(on) => setAlarm(on)}
            disabled={!truck.driver}
            accessibilityLabel={t('planner.dayPlan.alarm')}
            trackColor={{ true: c.primary, false: c.border }}
          />
          <View style={styles.fill}>
            <Text style={[styles.text, { color: c.foreground }]}>{t('planner.dayPlan.alarm')}</Text>
            <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.dayPlan.alarmHint')}</Text>
          </View>
          <View style={styles.alarmTime}>
            <TimeField
              label={t('planner.dayPlan.alarm')}
              value={alarmTime}
              opensOn="06:00"
              disabled={!truck.driver}
              onChange={(time) => setAlarm(true, time)}
            />
          </View>
        </View>

        {/* What the driver gets */}
        <Labelled label={t('planner.dayPlan.preview')}>
          <View style={[styles.preview, { backgroundColor: `${c.primary}14` }]}>
            {empty ? (
              <Text style={[styles.text, { color: c.mutedForeground }]}>{t('planner.dayPlan.previewEmpty')}</Text>
            ) : (
              <Text style={[styles.text, { color: c.foreground }]}>
                <Text style={{ fontWeight: '700' }}>{messageTitle}</Text>
                {`\n${messageLines.join('\n')}`}
              </Text>
            )}
            <Text style={[styles.small, { color: c.mutedForeground }]}>
              {t(
                !truck.driver
                  ? 'planner.dayPlan.noDriver'
                  : viaTrip
                    ? 'planner.dayPlan.viaTrip'
                    : 'planner.dayPlan.viaDm',
              )}
              {draft.alarmAt ? ` · ${t('planner.dayPlan.alarmNote', { time: alarmTime })}` : ''}
            </Text>
          </View>
        </Labelled>
      </InsetKeyboardScrollView>

      <View
        style={[
          styles.footer,
          { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: bottomBarPadding(insets) },
        ]}
      >
        {note || plan?.sentAt ? (
          <View style={styles.status} accessibilityLiveRegion="polite">
            <Ionicons name="checkmark" size={15} color={green(scheme).fg} />
            <Text style={[styles.small, { color: green(scheme).fg }]}>
              {note ??
                t('planner.dayPlan.sentAt', {
                  time: formatDateTime(plan!.sentAt!, {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  }),
                })}
            </Text>
          </View>
        ) : null}
        <View style={styles.row}>
          {hasDraft ? (
            <Pressable
              onPress={removeDraft}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={t('planner.dayPlan.deleteDraft')}
              style={styles.trash}
            >
              <Ionicons name="trash-outline" size={20} color={c.destructive} />
            </Pressable>
          ) : null}
          <Button flex={1} label={t('common.save')} disabled={busy} onPress={() => void save()} />
          <Button
            flex={1.4}
            kind="primary"
            icon="send"
            busy={busy ? <ActivityIndicator size="small" color={c.primaryForeground} /> : undefined}
            label={t(plan?.sentAt ? 'planner.dayPlan.resend' : 'planner.phone.send')}
            disabled={busy || empty || !truck.driver}
            onPress={send}
          />
        </View>
      </View>

      {mapOpen ? (
        <ParkingMapModal
          truck={truck}
          stops={stops}
          parkings={draft.parkings}
          onAdd={(p) => setDraft((d) => ({ ...d, parkings: addParking(d.parkings, p) }))}
          onRemove={(p) => setDraft((d) => ({ ...d, parkings: removeParkingAt(d.parkings, p) }))}
          onClose={() => setMapOpen(false)}
        />
      ) : null}
      {stopsOpen ? (
        <Sheet open onClose={() => setStopsOpen(false)} title={t('planner.dayPlan.arrivalStop')}>
          <InsetScrollView bottomGap={0}>
            <SheetItem title={t('planner.dayPlan.noStop')} selected={!stop} onPress={() => pickStop(null)} />
            {destinations.map((s) => (
              <SheetItem
                key={s.id}
                left={<Ionicons name="location" size={18} color={stopColor(s.type)} />}
                title={heading(s)}
                sub={[s.address, s.windowDate ? shortDay(s.windowDate) : null].filter(Boolean).join(' · ')}
                selected={s.id === stop?.id}
                onPress={() => pickStop(s)}
              />
            ))}
          </InsetScrollView>
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  fill: { flex: 1, minWidth: 0 },
  form: { padding: Spacing.md, gap: Spacing.lg },
  spinner: { paddingVertical: Spacing.xl },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  day: { flexGrow: 1, minHeight: 42, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center' },
  dayText: { fontSize: 13, fontWeight: '600' },
  row: { flexDirection: 'row', gap: Spacing.sm },
  parkingButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  pause: { flex: 1, minHeight: 46, borderWidth: 1, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  pauseText: { fontSize: 14.5, fontWeight: '600' },
  select: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 46, borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  selectText: { flex: 1, fontSize: 15 },
  fromOrder: { fontSize: 11, fontWeight: '600', borderRadius: 5, overflow: 'hidden', paddingHorizontal: 6, paddingVertical: 2 },
  order: { borderWidth: 1, borderRadius: 12, padding: Spacing.md, gap: 5 },
  orderTitle: { fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  text: { fontSize: 14.5, lineHeight: 21 },
  small: { fontSize: 12.5, lineHeight: 17 },
  info: { minHeight: 72, textAlignVertical: 'top' },
  alarm: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  alarmTime: { width: 112 },
  preview: { borderRadius: 14, padding: Spacing.md, gap: Spacing.sm },
  footer: { gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  trash: { width: 46, height: 46, alignItems: 'center', justifyContent: 'center' },
});
