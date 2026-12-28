import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Button, Input } from '@/components/planner/form-parts';
import { AddressSheet } from '@/components/planner/map/address-sheet';
import { LinkButton } from '@/components/planner/map/map-parts';
import { RoutePoints } from '@/components/planner/map/route-points';
import { TimeField, WhenPicker } from '@/components/planner/time-field';
import { amber } from '@/components/planner/tones';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { TripRoute } from '@/hooks/use-trip-route';
import { toLocalInput } from '@/lib/day-plan';
import { legsOfRows, planDrive } from '@/lib/driving-time';
import { formatDate, formatTime } from '@/lib/format-date';
import { formatCoords, HERE, VEHICLE_LIMITS, type Vehicle } from '@/lib/road-places';
import type { TripStop } from '@/lib/types';

/** The next tap adds a point to the route. */
export const NEW_VIA = 'via';

const HM = { hour: '2-digit', minute: '2-digit' } as const;
const DAY = { weekday: 'short', day: '2-digit', month: '2-digit' } as const;
const clockOf = (d: Date) => `${formatDate(d, DAY)}, ${formatTime(d, HM)}`;

/** When the truck leaves and how long its driver has been at the wheel. */
export function useDriveTimes() {
  const [start, setStart] = useState(() => toLocalInput(new Date().toISOString()));
  const [driven, setDriven] = useState(0);
  return { start, setStart, driven, setDriven };
}
export type DriveTimes = ReturnType<typeof useDriveTimes>;

/** The route in numbers: total time with the breaks, the distance, the arrival. */
export function RouteTotals({ trip, times }: { trip: TripRoute; times: DriveTimes }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const duration = useDuration();
  const { route, routing, line, rows } = trip;
  if (routing) {
    return (
      <View style={styles.status}>
        <ActivityIndicator size="small" color={c.primary} />
        <Text style={[styles.text, { color: c.foreground }]}>{t('planner.parkingMap.routing')}</Text>
      </View>
    );
  }
  if (!route) {
    const text = !rows.length ? 'planner.map.empty' : line.length > 1 ? 'planner.parkingMap.straightLine' : null;
    return text ? <Text style={[styles.text, { color: c.mutedForeground }]}>{t(text)}</Text> : null;
  }
  const total = planDrive(route.minutes, times.driven * 60);
  const arrival = new Date(new Date(times.start).getTime() + total.total * 60_000);
  return (
    <View accessibilityLiveRegion="polite">
      <View style={styles.big}>
        <Text style={[styles.total, { color: c.foreground }]}>{duration(total.total)}</Text>
        <Text style={[styles.text, { color: c.mutedForeground }]}>{t('planner.parkingMap.km', { km: route.km })}</Text>
      </View>
      <Text style={[styles.text, { color: c.foreground }]}>
        {t('planner.map.arrival')} {clockOf(arrival)}
      </Text>
      {total.breaks + total.rests > 0 ? (
        <Text style={[styles.small, { color: c.mutedForeground }]}>
          {t('planner.map.driving')} {duration(route.minutes)} ·{' '}
          {t('planner.map.breaksList', { breaks: total.breaks, rests: total.rests })}
        </Text>
      ) : null}
      {route.limits?.length ? (
        <Text style={[styles.small, { color: c.destructive }]}>
          {t('planner.parkingMap.limits', { list: route.limits.join(', ') })}
        </Text>
      ) : null}
    </View>
  );
}

export function useDuration() {
  const { t } = useTranslation();
  return (min: number) => {
    const all = Math.round(min);
    return t('planner.map.duration', { h: Math.floor(all / 60), min: all % 60 });
  };
}

/** Everything about the route: its points, the truck's place, the time, the sizes. */
export function RouteDetails({
  trip,
  stops,
  times,
  withTruck,
  onPlacing,
  onDragging,
  onTyping,
}: {
  trip: TripRoute;
  stops: TripStop[];
  times: DriveTimes;
  withTruck: boolean;
  onPlacing: (target: string) => void;
  onDragging: (on: boolean) => void;
  /** A field low in the panel got the keyboard. */
  onTyping: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const duration = useDuration();
  const { route, rows, vehicle, position } = trip;
  const { start, setStart, driven, setDriven } = times;
  /** Whose address is looked for: a stop's id, NEW_VIA or HERE. */
  const [finding, setFinding] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const leaves = new Date(start);
  const after = (min: number) => clockOf(new Date(leaves.getTime() + min * 60_000));
  // Leg and arrival of each row that is on the map.
  const legs = useMemo(() => legsOfRows(rows.map((r) => !!(r.stop ?? r.via)!.at), route?.legs), [rows, route]);
  const setVehicle = (patch: Partial<Vehicle>) => trip.setVehicle({ ...vehicle, ...patch });
  const [day, time] = [start.slice(0, 10), start.slice(11, 16)];

  return (
    <View>
      <View style={[styles.block, { borderTopColor: c.border }]}>
        <RoutePoints
          trip={trip}
          legs={legs}
          arrival={(min) => after(planDrive(min, driven * 60).total)}
          start={clockOf(leaves)}
          duration={duration}
          onDragging={onDragging}
          onFind={setFinding}
          onPointAtMap={onPlacing}
        />
        <View style={styles.row}>
          <Pressable
            onPress={() => setFinding(NEW_VIA)}
            accessibilityRole="button"
            accessibilityLabel={t('planner.parkingMap.addVia')}
            style={[styles.field, { borderColor: c.border, backgroundColor: c.card }]}
          >
            <Ionicons name="add" size={18} color={c.mutedForeground} />
            <Text style={[styles.text, styles.fill, { color: c.mutedForeground }]} numberOfLines={1}>
              {t('planner.map.addressPlaceholder')}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => onPlacing(NEW_VIA)}
            accessibilityRole="button"
            accessibilityLabel={`${t('planner.parkingMap.addVia')}: ${t('planner.parkingMap.showOnMap')}`}
            style={[styles.square, { borderColor: c.border, backgroundColor: c.card }]}
          >
            <Ionicons name="location-outline" size={20} color={c.foreground} />
          </Pressable>
        </View>
        {trip.changed ? (
          <View style={styles.center}>
            <LinkButton icon="refresh" label={t('planner.phone.resetRoute')} onPress={trip.reset} />
          </View>
        ) : null}
      </View>

      {withTruck ? (
        <More icon="bus-outline" title={t('planner.parkingMap.truckNow')} open={!!position}>
          {position ? (
            <>
              <Text style={[styles.text, { color: c.foreground }]}>
                {t('planner.parkingMap.truckAt', {
                  at: formatCoords({ lat: position.at[0], lng: position.at[1] }),
                  time: formatTime(position.time, HM),
                })}
              </Text>
              {trip.allStops.length ? (
                <>
                  <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.parkingMap.goesTo')}</Text>
                  {trip.allStops.map((s) => {
                    const on = s.id === trip.nextId;
                    return (
                      <Pressable
                        key={s.id}
                        onPress={() => trip.setNext(s.id)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        style={styles.choice}
                      >
                        <Ionicons
                          name={on ? 'radio-button-on' : 'radio-button-off'}
                          size={20}
                          color={on ? c.primary : c.mutedForeground}
                        />
                        <Text style={[styles.text, styles.fill, { color: c.foreground }]}>{s.label}</Text>
                      </Pressable>
                    );
                  })}
                </>
              ) : null}
              <LinkButton icon="close" label={t('planner.parkingMap.clearPosition')} onPress={() => trip.setHere(null)} />
            </>
          ) : (
            <View style={styles.row}>
              <Button flex={1} icon="search" label={t('planner.map.findAddress')} onPress={() => setFinding(HERE)} />
              <Button
                flex={1}
                icon="location-outline"
                label={t('planner.parkingMap.showOnMap')}
                onPress={() => onPlacing(HERE)}
              />
            </View>
          )}
        </More>
      ) : null}

      <More icon="time-outline" title={t('planner.map.time')}>
        <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.map.start')}</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => setPicking(true)}
            accessibilityRole="button"
            accessibilityLabel={`${t('planner.map.start')}: ${formatDate(leaves, DAY)}`}
            style={[styles.field, { borderColor: c.border, backgroundColor: c.card }]}
          >
            <Text style={[styles.value, styles.fill, { color: c.foreground }]}>{formatDate(leaves, DAY)}</Text>
            <Ionicons name="calendar-outline" size={17} color={c.mutedForeground} />
          </Pressable>
          <View style={styles.fill}>
            <TimeField
              value={time}
              opensOn={time}
              label={t('planner.map.start')}
              onChange={(x) => setStart(`${day}T${x}`)}
            />
          </View>
        </View>
        <View style={styles.row}>
          <Text style={[styles.text, styles.fill, { color: c.foreground }]}>{t('planner.map.driven')}</Text>
          <Step icon="remove" label={t('planner.phone.less')} disabled={driven <= 0} onPress={() => setDriven(driven - 1)} />
          <Text style={[styles.value, styles.hours, { color: c.foreground }]}>
            {t('planner.map.hours', { h: driven })}
          </Text>
          <Step icon="add" label={t('planner.phone.moreHours')} disabled={driven >= 9} onPress={() => setDriven(driven + 1)} />
        </View>
        <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.map.timeNote')}</Text>
      </More>

      <More icon="resize-outline" title={t('planner.map.vehicle')}>
        <View style={styles.row}>
          {(['height', 'length', 'weight'] as const).map((k) => (
            <SizeField
              // A size set on the web comes in too.
              key={`${k}:${vehicle[k]}`}
              label={t(`planner.map.${k}`)}
              value={vehicle[k]}
              limits={VEHICLE_LIMITS[k]}
              onFocus={onTyping}
              onChange={(n) => setVehicle({ [k]: n })}
            />
          ))}
        </View>
        <View style={styles.row}>
          <Text style={[styles.text, styles.fill, { color: c.foreground }]}>{t('planner.map.avoidFerries')}</Text>
          <Switch
            value={vehicle.avoidFerries}
            onValueChange={(avoidFerries) => setVehicle({ avoidFerries })}
            trackColor={{ true: c.primary, false: c.border }}
            accessibilityLabel={t('planner.map.avoidFerries')}
          />
        </View>
      </More>

      {finding ? (
        <AddressSheet
          title={t(
            finding === NEW_VIA
              ? 'planner.parkingMap.addVia'
              : finding === HERE
                ? 'planner.parkingMap.truckNow'
                : 'planner.map.findAddress',
          )}
          initial={stops.find((s) => s.id === finding)?.address ?? ''}
          onPick={(p) => {
            if (finding === HERE) trip.setHere(p.at);
            else if (finding !== NEW_VIA) trip.place(finding, p.at);
            // A trip's own order is known: the point goes where it fits. A
            // route without a trip is entered from the start to the end.
            else if (stops.length) trip.addVia(p.at, p.at, p.label);
            else trip.appendVia(p.at, p.label);
          }}
          onPointAtMap={() => onPlacing(finding)}
          onClose={() => setFinding(null)}
        />
      ) : null}
      {picking ? (
        <WhenPicker
          mode="date"
          value={day}
          title={t('planner.map.start')}
          onPick={(d) => setStart(`${d}T${time}`)}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}

/** Stops without a place on the map, said where the panel is closed. */
export function MissingNote({ trip, onPress }: { trip: TripRoute; onPress: () => void }) {
  const { t } = useTranslation();
  const tone = amber(useColorScheme() ?? 'light');
  if (!trip.missing.length) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.missing, { backgroundColor: tone.bg }]}>
      <Ionicons name="alert-circle-outline" size={17} color={tone.fg} />
      <Text style={[styles.small, styles.fill, { color: tone.fg }]} numberOfLines={2}>
        {t('planner.map.noPlace')}: {trip.missing.map((m) => m.label).join('; ')}
      </Text>
    </Pressable>
  );
}

/** A line that opens: what is needed now and then. */
function More({
  icon,
  title,
  open: first = false,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  open?: boolean;
  children: ReactNode;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  const [open, setOpen] = useState(first);
  return (
    <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }}>
      <Pressable
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={styles.more}
      >
        <Ionicons name={icon} size={19} color={c.mutedForeground} />
        <Text style={[styles.moreText, styles.fill, { color: c.foreground }]}>{title}</Text>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={c.mutedForeground} />
      </Pressable>
      {open ? <View style={styles.inside}>{children}</View> : null}
    </View>
  );
}

function Step({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'add' | 'remove';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${t('planner.map.driven')}: ${label}`}
      accessibilityState={{ disabled }}
      style={[styles.square, { borderColor: c.border, backgroundColor: c.card, opacity: disabled ? 0.4 : 1 }]}
    >
      <Ionicons name={icon} size={20} color={c.foreground} />
    </Pressable>
  );
}

/** A number that counts only when it is finished and within the limits. */
function SizeField({
  label,
  value,
  limits,
  onFocus,
  onChange,
}: {
  label: string;
  value: number;
  limits: readonly [number, number];
  onFocus: () => void;
  onChange: (n: number) => void;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  const [text, setText] = useState(String(value));
  const commit = () => {
    const n = Number(text.replace(',', '.'));
    if (!text.trim() || !Number.isFinite(n)) return setText(String(value));
    const ok = Math.min(limits[1], Math.max(limits[0], n));
    setText(String(ok));
    if (ok !== value) onChange(ok);
  };
  return (
    <View style={styles.size}>
      <Text style={[styles.small, { color: c.mutedForeground }]} numberOfLines={1}>
        {label}
      </Text>
      <Input
        value={text}
        onChangeText={setText}
        onFocus={onFocus}
        onBlur={commit}
        keyboardType="decimal-pad"
        returnKeyType="done"
        maxLength={6}
        selectTextOnFocus
        accessibilityLabel={label}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  big: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm },
  total: { fontSize: 23, fontWeight: '800', fontVariant: ['tabular-nums'] },
  text: { fontSize: 14.5 },
  small: { fontSize: 13, lineHeight: 18 },
  value: { fontSize: 15.5, fontVariant: ['tabular-nums'] },
  hours: { minWidth: 52, textAlign: 'center' },
  fill: { flex: 1, minWidth: 0 },
  block: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: Spacing.sm, gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  center: { alignItems: 'center' },
  field: {
    flex: 1,
    minWidth: 0,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  square: { width: 46, height: 46, borderWidth: 1, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 42 },
  missing: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.md, padding: Spacing.sm },
  more: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 50 },
  moreText: { fontSize: 15.5 },
  inside: { gap: Spacing.sm, paddingBottom: Spacing.md },
  size: { flex: 1, minWidth: 0, gap: 4 },
});
