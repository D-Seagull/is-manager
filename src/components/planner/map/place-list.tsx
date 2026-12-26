import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  // eslint-disable-next-line no-restricted-imports -- height-capped list in the map's panel; the panel pads past the nav bar
  FlatList,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/planner/form-parts';
import { LinkButton, PlaceIcon } from '@/components/planner/map/map-parts';
import type { PlaceText } from '@/components/planner/map/place-card';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { MapPlace } from '@/lib/road-places';

/** Booking happens on their sites; we hold none of their data. */
const BOOKING = [
  { name: 'TRAVIS', url: 'https://www.yourtravis.com/' },
  { name: 'SNAP', url: 'https://snapacc.com/map/' },
];

/** The parkings along the route, nearest to the start first. */
export function PlaceList({
  places,
  text,
  state,
  truncated,
  pick,
  onOpen,
  onRetry,
  onPointAtMap,
}: {
  places: MapPlace[];
  text: PlaceText;
  state: 'noRoute' | 'failed' | 'loading' | 'ready';
  truncated: boolean;
  /** Boxes to tick; missing = this person doesn't plan the truck. */
  pick?: { label: string; isOn: (p: MapPlace) => boolean; full: boolean; onToggle: (p: MapPlace, on: boolean) => void };
  onOpen: (p: MapPlace) => void;
  onRetry: () => void;
  onPointAtMap: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const words = [styles.empty, { color: c.mutedForeground }];

  return (
    <View style={styles.root}>
      {state === 'noRoute' ? (
        <View style={styles.center}>
          <Text style={words}>{t('planner.parkingMap.noRoute')}</Text>
          <Button icon="location-outline" label={t('planner.parkingMap.searchHere')} onPress={onPointAtMap} />
        </View>
      ) : state === 'failed' ? (
        <View style={styles.center}>
          <Text style={words}>{t('planner.parkingMap.failed')}</Text>
          <Button icon="refresh" label={t('planner.parkingMap.retry')} onPress={onRetry} />
        </View>
      ) : (
        <FlatList
          data={places}
          keyExtractor={(p) => p.id}
          extraData={pick}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
          style={styles.list}
          ListEmptyComponent={
            state === 'loading' ? (
              <ActivityIndicator color={c.primary} style={styles.spinner} />
            ) : (
              <Text style={words}>{t('planner.parkingMap.nothing')}</Text>
            )
          }
          ListFooterComponent={
            truncated ? <Text style={words}>{t('planner.parkingMap.truncated')}</Text> : undefined
          }
          renderItem={({ item: p }) => {
            const on = pick?.isOn(p) ?? false;
            const off = !on && !!pick?.full;
            return (
              <View style={[styles.item, { borderBottomColor: c.border }]}>
                {pick ? (
                  <Pressable
                    onPress={() => pick.onToggle(p, !on)}
                    disabled={off}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: off }}
                    accessibilityLabel={`${pick.label}: ${text.title(p)}`}
                    style={[styles.box, { opacity: off ? 0.35 : 1 }]}
                  >
                    <Ionicons
                      name={on ? 'checkbox' : 'square-outline'}
                      size={23}
                      color={on ? c.primary : c.mutedForeground}
                    />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => onOpen(p)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.open, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <PlaceIcon category={p.category} />
                  <View style={styles.fill}>
                    <View style={styles.name}>
                      <Text style={[styles.title, { color: c.foreground }]}>{text.title(p)}</Text>
                      {p.confirmed ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={16}
                          color={c.primary}
                          accessibilityLabel={t('planner.parkingMap.confirmedOne')}
                        />
                      ) : null}
                    </View>
                    <Text style={[styles.small, { color: c.mutedForeground }]}>{text.facts(p)}</Text>
                    {p.note ? (
                      <Text style={[styles.small, styles.note, { color: c.foreground }]} numberOfLines={1}>
                        {p.note}
                      </Text>
                    ) : null}
                  </View>
                </Pressable>
              </View>
            );
          }}
        />
      )}
      <View style={[styles.booking, { borderTopColor: c.border }]}>
        <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.parkingMap.booking')}</Text>
        {BOOKING.map((b) => (
          <LinkButton key={b.name} label={b.name} onPress={() => void Linking.openURL(b.url).catch(() => {})} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  list: { flexGrow: 0, flexShrink: 1 },
  center: { alignItems: 'center', gap: Spacing.sm, paddingBottom: Spacing.lg },
  empty: { fontSize: 14, lineHeight: 20, textAlign: 'center', paddingVertical: Spacing.md },
  spinner: { paddingVertical: Spacing.xl },
  item: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  box: { width: 40, minHeight: 48, alignItems: 'flex-start', paddingTop: 10 },
  open: { flex: 1, minWidth: 0, flexDirection: 'row', gap: 10, paddingVertical: 11 },
  fill: { flex: 1, minWidth: 0, gap: 1 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
  small: { fontSize: 13, lineHeight: 18 },
  note: { fontStyle: 'italic' },
  booking: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 2,
  },
});
