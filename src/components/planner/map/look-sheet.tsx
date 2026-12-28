import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
// eslint-disable-next-line no-restricted-imports -- a short list inside a sheet, which pads the nav bar itself
import { ScrollView, StyleSheet, View } from 'react-native';

import { Sheet, SheetDivider, SheetItem } from '@/components/planner/sheet';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { MAP_VIEWS, type MapLook } from '@/lib/map-look';

const ICONS = {
  normal: 'map-outline',
  truck: 'bus-outline',
  satellite: 'earth-outline',
  terrain: 'triangle-outline',
  night: 'moon-outline',
  osm: 'leaf-outline',
} as const;

/** How the map looks: HERE's views, truck signs, jams. */
export function LookSheet({
  look,
  onLook,
  onClose,
}: {
  look: MapLook;
  onLook: (look: MapLook) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Sheet open onClose={onClose} title={t('planner.parkingMap.mapView')}>
      <ScrollView style={styles.scroll}>
        {MAP_VIEWS.map((view) => (
          <SheetItem
            key={view}
            left={<Ionicons name={ICONS[view]} size={20} color={c.foreground} />}
            title={t(`planner.parkingMap.views.${view}`)}
            selected={look.view === view}
            right={look.view === view ? <Ionicons name="checkmark" size={21} color={c.primary} /> : undefined}
            onPress={() => {
              onLook({ ...look, view });
              onClose();
            }}
          />
        ))}
        <SheetDivider />
        <View>
          {(['signs', 'traffic'] as const).map((k) => (
            <SheetItem
              key={k}
              left={
                <Ionicons
                  name={k === 'signs' ? 'warning-outline' : 'speedometer-outline'}
                  size={20}
                  color={c.foreground}
                />
              }
              title={t(`planner.parkingMap.${k}`)}
              // The free map has no truck signs.
              disabled={k === 'signs' && look.view === 'osm'}
              right={
                <Ionicons
                  name={look[k] ? 'checkbox' : 'square-outline'}
                  size={23}
                  color={look[k] ? c.primary : c.mutedForeground}
                />
              }
              onPress={() => onLook({ ...look, [k]: !look[k] })}
            />
          ))}
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
});
