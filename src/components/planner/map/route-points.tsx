import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, Pressable, StyleSheet, Text, View, type GestureResponderHandlers } from 'react-native';

import { RouteMark } from '@/components/planner/map/map-parts';
import { amber } from '@/components/planner/tones';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { RouteRow, TripRoute } from '@/hooks/use-trip-route';
import type { Leg } from '@/lib/driving-time';
import { formatCoords } from '@/lib/road-places';

const labelOf = (r: RouteRow) =>
  r.stop ? r.stop.label : r.via!.label || formatCoords({ lat: r.via!.at[0], lng: r.via!.at[1] });

/** The route's points, moved by the handle on the right. */
export function RoutePoints({
  trip,
  legs,
  arrival,
  start,
  duration,
  onDragging,
  onFind,
  onPointAtMap,
}: {
  trip: TripRoute;
  /** The road to each row; null = the first one, or not on the map. */
  legs: (Leg | null)[];
  /** Clock time after this much driving. */
  arrival: (minutes: number) => string;
  /** When the first point is left. */
  start: string;
  duration: (minutes: number) => string;
  /** The panel must not scroll meanwhile. */
  onDragging: (on: boolean) => void;
  onFind: (stopId: string) => void;
  onPointAtMap: (stopId: string) => void;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const { rows } = trip;
  // The truck itself stays first.
  const first = trip.position ? 1 : 0;
  const [drag, setDrag] = useState<{ from: number; to: number; dy: number } | null>(null);
  /** Where each row stands, by its id. */
  const spots = useRef<Record<string, { y: number; h: number }>>({});
  const idOf = (r: RouteRow) => (r.stop ?? r.via)!.id;

  const target = (from: number, dy: number) => {
    const own = spots.current[idOf(rows[from])];
    if (!own) return from;
    const middle = own.y + own.h / 2 + dy;
    let to = from;
    let near = Infinity;
    rows.forEach((r, i) => {
      const s = spots.current[idOf(r)];
      const away = s ? Math.abs(s.y + s.h / 2 - middle) : Infinity;
      if (i >= first && away < near) [to, near] = [i, away];
    });
    return to;
  };

  return (
    <View accessibilityLabel={t('planner.map.points')}>
      {rows.map((r, i) => {
        const id = idOf(r);
        const { at } = (r.stop ?? r.via)!;
        const leg = legs[i];
        const moving = drag?.from === i;
        const label = labelOf(r);
        return (
          <View
            key={id}
            onLayout={(e) => {
              const { y, height } = e.nativeEvent.layout;
              spots.current[id] = { y, h: height };
            }}
            style={moving && { zIndex: 2, transform: [{ translateY: drag.dy }] }}
          >
            {leg ? (
              <View style={[styles.leg, { borderLeftColor: c.border }]}>
                <Text style={[styles.small, { color: c.mutedForeground }]}>
                  {t('planner.parkingMap.km', { km: leg.km })} · {duration(leg.minutes)}
                </Text>
              </View>
            ) : null}
            <View
              style={[
                styles.row,
                { backgroundColor: moving || (drag && drag.to === i) ? c.muted : 'transparent', opacity: moving ? 0.9 : 1 },
              ]}
            >
              {r.stop ? <RouteMark mark={r.stop.mark} /> : <View style={styles.via} />}
              <View style={styles.fill}>
                <Text style={[styles.label, { color: c.foreground }]}>{label}</Text>
                {at && (leg || i === rows.findIndex((x) => (x.stop ?? x.via)!.at)) ? (
                  <Text style={[styles.small, { color: c.mutedForeground }]}>
                    {leg ? t('planner.map.around', { time: arrival(leg.sum) }) : `${t('planner.map.start')} ${start}`}
                  </Text>
                ) : null}
                {at ? null : (
                  <>
                    <Text style={[styles.small, { color: amber(scheme).fg }]}>{t('planner.map.noPlace')}</Text>
                    <View style={styles.links}>
                      <Pressable onPress={() => onFind(id)} hitSlop={6} accessibilityRole="button" style={styles.link}>
                        <Text style={[styles.linkText, { color: c.primary }]}>{t('planner.map.findAddress')}</Text>
                      </Pressable>
                      <Pressable onPress={() => onPointAtMap(id)} hitSlop={6} accessibilityRole="button" style={styles.link}>
                        <Text style={[styles.linkText, { color: c.primary }]}>{t('planner.parkingMap.showOnMap')}</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </View>
              {r.via ? (
                <Pressable
                  onPress={() => trip.removeVia(id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('planner.map.remove')}: ${label}`}
                  style={styles.icon}
                >
                  <Ionicons name="close" size={21} color={c.mutedForeground} />
                </Pressable>
              ) : null}
              {i >= first && rows.length - first > 1 ? (
                <Handle
                  label={`${t('planner.phone.dragPoint')}: ${label}`}
                  onStep={(by) => trip.moveRow(i, i + by)}
                  onMove={(dy) => {
                    if (!drag) onDragging(true);
                    setDrag({ from: i, to: target(i, dy), dy });
                  }}
                  onEnd={(dy) => {
                    onDragging(false);
                    setDrag(null);
                    if (dy) trip.moveRow(i, target(i, dy));
                  }}
                />
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function Handle({
  label,
  onStep,
  onMove,
  onEnd,
}: {
  label: string;
  onStep: (by: -1 | 1) => void;
  onMove: (dy: number) => void;
  onEnd: (dy: number) => void;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  // One responder for the row's life; it calls the handlers of the last render.
  const on = useRef({ onMove, onEnd });
  useEffect(() => {
    on.current = { onMove, onEnd };
  });
  const [handlers, setHandlers] = useState<GestureResponderHandlers>();
  useEffect(() => {
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      // The panel's list can't take the touch over for scrolling.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => on.current.onMove(0),
      onPanResponderMove: (_e, g) => on.current.onMove(g.dy),
      onPanResponderRelease: (_e, g) => on.current.onEnd(g.dy),
      onPanResponderTerminate: () => on.current.onEnd(0),
    });
    setHandlers(pan.panHandlers);
  }, []);
  return (
    <View
      {...handlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'increment' ? -1 : 1)}
      style={styles.icon}
    >
      <Ionicons name="reorder-two" size={23} color={c.mutedForeground} />
    </View>
  );
}

const styles = StyleSheet.create({
  leg: { marginLeft: 12.5, borderLeftWidth: 1.5, paddingLeft: 23, paddingVertical: 5 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, borderRadius: Radius.md, paddingVertical: 5 },
  via: { width: 22, height: 22, margin: 2, borderRadius: 11, borderWidth: 5, borderColor: '#1D4ED8', backgroundColor: '#FFFFFF' },
  fill: { flex: 1, minWidth: 0, gap: 1, minHeight: 34, justifyContent: 'center' },
  label: { fontSize: 14.5, fontWeight: '600' },
  small: { fontSize: 13, fontVariant: ['tabular-nums'] },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.lg },
  link: { minHeight: 32, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600' },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', marginVertical: -3 },
});
