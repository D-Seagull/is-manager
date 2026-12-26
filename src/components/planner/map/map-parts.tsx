import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { StopDot } from '@/components/planner/calendar-parts';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { PlaceFacts } from '@/hooks/use-road-places';
import type { MapMark } from '@/lib/map-marks';
import { CATEGORY_COLOR, type Category } from '@/lib/road-places';

/** Lucide's "factory", the same as on the map's signs. */
const FACTORY =
  'M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5a.5.5 0 0 0-.769-.422l-4.462 2.844A.5.5 0 0 1 15 10.5v-2a.5.5 0 0 0-.769-.422L9.77 10.922A.5.5 0 0 1 9 10.5V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2zM8 16h.01M12 16h.01M16 16h.01';
/** What a sign says besides its colour: "P€" costs money, "P?" nobody knows. */
const LETTERS: Record<Exclude<Category, 'industrial'>, string> = { free: 'P', paid: 'P€', unknown: 'P?' };

/** The sign of a place in lists and buttons. */
export function PlaceIcon({ category, off }: { category: Category; off?: boolean }) {
  return (
    <View style={[styles.sign, { backgroundColor: CATEGORY_COLOR[category], opacity: off ? 0.4 : 1 }]}>
      {category === 'industrial' ? (
        <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
          <Path d={FACTORY} stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      ) : (
        <Text allowFontScaling={false} style={styles.signText}>
          {LETTERS[category]}
        </Text>
      )}
    </View>
  );
}

const MARK = {
  parking: { icon: 'bed', bg: '#4F46E5' },
  crossing: { icon: 'boat', bg: '#0369A1' },
  truck: { icon: 'bus', bg: '#111827' },
  new: { icon: 'add', bg: '#111827' },
} as const;

/** A point of the route, on the map and in the list of points. */
export function RouteMark({ mark, size = 26 }: { mark: MapMark; size?: number }) {
  if (!(mark in MARK)) return <StopDot kind={mark as Exclude<MapMark, keyof typeof MARK>} size={size} />;
  const { icon, bg } = MARK[mark as keyof typeof MARK];
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg }]}>
      <Ionicons name={icon} size={size * 0.62} color="#FFFFFF" />
    </View>
  );
}

/** A round button that can be on; the ones over the map throw a shadow. */
export function Chip({
  label,
  count,
  left,
  on,
  over,
  disabled,
  onPress,
}: {
  label: string;
  count?: number;
  left?: ReactNode;
  on?: boolean;
  over?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={{ top: 5, bottom: 5 }}
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      accessibilityState={{ selected: on, disabled }}
      style={({ pressed }) => [
        styles.chip,
        { borderColor: on ? c.primary : c.border, backgroundColor: pressed ? c.muted : c.card },
        over && styles.over,
      ]}
    >
      {/* The tint goes over a solid colour: the map must not show through. */}
      {on ? <View style={[StyleSheet.absoluteFill, styles.tint, { backgroundColor: c.primary }]} /> : null}
      {left}
      <Text style={[styles.chipText, { color: on ? c.foreground : c.mutedForeground }]}>{label}</Text>
      {count === undefined ? null : <Text style={[styles.count, { color: c.mutedForeground }]}>{count}</Text>}
    </Pressable>
  );
}

export type FactsCategory = Exclude<Category, 'unknown'>;
export const FACTS: Record<FactsCategory, Pick<PlaceFacts, 'kind' | 'fee'>> = {
  free: { kind: 'PARKING', fee: false },
  paid: { kind: 'PARKING', fee: true },
  industrial: { kind: 'INDUSTRIAL', fee: null },
};

/** Free / paid / industrial zone: what the person knows about the place. */
export function FactsPicker({
  value,
  disabled,
  onChange,
}: {
  value: Category | null;
  disabled?: boolean;
  onChange: (c: FactsCategory) => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.wrap} accessibilityLabel={t('planner.parkingMap.type')}>
      {(Object.keys(FACTS) as FactsCategory[]).map((x) => (
        <Chip
          key={x}
          on={value === x}
          disabled={disabled}
          left={<PlaceIcon category={x} />}
          label={t(`planner.parkingMap.pickType.${x}`)}
          onPress={() => value !== x && onChange(x)}
        />
      ))}
    </View>
  );
}

/** A line of text that is pressed: links under a card. */
export function LinkButton({
  label,
  icon,
  color,
  disabled,
  onPress,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  color?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.link, { opacity: disabled ? 0.5 : pressed ? 0.6 : 1 }]}
    >
      {icon ? <Ionicons name={icon} size={16} color={color ?? c.primary} /> : null}
      <Text style={[styles.linkText, { color: color ?? c.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sign: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  signText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', letterSpacing: -0.4 },
  mark: { alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 38,
    borderWidth: 1,
    borderRadius: 19,
    paddingHorizontal: Spacing.md,
    overflow: 'hidden',
  },
  over: { overflow: 'visible', elevation: 3, shadowColor: '#000', shadowOpacity: 0.16, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } },
  tint: { opacity: 0.12, borderRadius: 19 },
  chipText: { fontSize: 14, fontWeight: '600' },
  count: { fontSize: 13.5, fontVariant: ['tabular-nums'] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36 },
  linkText: { fontSize: 14.5, fontWeight: '600' },
});
