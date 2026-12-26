import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  // eslint-disable-next-line no-restricted-imports -- content of a sheet; the sheet pads past the nav bar
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { Button } from '@/components/planner/form-parts';
import { Chip, PlaceIcon } from '@/components/planner/map/map-parts';
import { Sheet, SheetCaption, SheetItem } from '@/components/planner/sheet';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { CATEGORIES, type Category, type PlaceFilter } from '@/lib/road-places';

const DISTANCES = [2, 5, 10, 20, 50] as const;

/** Which parkings to show: by type, by distance from the route, by what they have. */
export function FilterSheet({
  filter,
  km,
  counts,
  confirmed,
  shown,
  onFilter,
  onKm,
  onClose,
}: {
  filter: PlaceFilter;
  km: number;
  counts: Partial<Record<Category, number>>;
  /** How many confirmed ones there are. */
  confirmed: number;
  /** How many pass the filter. */
  shown: number;
  onFilter: (f: PlaceFilter) => void;
  onKm: (km: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Sheet open onClose={onClose} title={t('planner.phone.filters')}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.body}>
        <SheetCaption>{t('planner.parkingMap.type')}</SheetCaption>
        <View>
          {CATEGORIES.map((x) => {
            const on = filter.categories.includes(x);
            return (
              <SheetItem
                key={x}
                left={<PlaceIcon category={x} off={!on} />}
                title={t(`planner.parkingMap.category.${x}`)}
                right={
                  <View style={styles.right}>
                    <Text style={[styles.count, { color: c.mutedForeground }]}>{counts[x] ?? 0}</Text>
                    <Ionicons
                      name={on ? 'checkbox' : 'square-outline'}
                      size={23}
                      color={on ? c.primary : c.mutedForeground}
                    />
                  </View>
                }
                onPress={() =>
                  onFilter({
                    ...filter,
                    categories: on ? filter.categories.filter((k) => k !== x) : [...filter.categories, x],
                  })
                }
              />
            );
          })}
        </View>
        <SheetCaption>{t('planner.parkingMap.distance')}</SheetCaption>
        <View style={styles.wrap}>
          {DISTANCES.map((d) => (
            <Chip key={d} on={d === km} label={t('planner.parkingMap.km', { km: d })} onPress={() => onKm(d)} />
          ))}
        </View>
        <SheetCaption>{t('planner.phone.only')}</SheetCaption>
        <View style={styles.wrap}>
          <Chip
            on={filter.confirmed}
            label={t('planner.parkingMap.confirmed')}
            count={confirmed}
            onPress={() => onFilter({ ...filter, confirmed: !filter.confirmed })}
          />
          <Chip
            on={filter.shower}
            label={t('planner.parkingMap.shower')}
            onPress={() => onFilter({ ...filter, shower: !filter.shower })}
          />
          <Chip
            on={filter.toilets}
            label={t('planner.parkingMap.toilets')}
            onPress={() => onFilter({ ...filter, toilets: !filter.toilets })}
          />
        </View>
      </ScrollView>
      <Button kind="primary" label={t('planner.phone.showPlaces', { count: shown })} onPress={onClose} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { gap: Spacing.sm, paddingBottom: Spacing.sm },
  right: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  count: { fontSize: 14, fontVariant: ['tabular-nums'] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
});
