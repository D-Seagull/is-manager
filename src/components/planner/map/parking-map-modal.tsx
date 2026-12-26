import { Ionicons } from '@expo/vector-icons';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LicensePlate } from '@/components/license-plate';
import { RouteMap } from '@/components/planner/map/route-map';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { mapNoteKeys, useMapNotes } from '@/hooks/use-map-notes';
import type { ParkingDraft } from '@/lib/day-plan';
import type { BoardTruck } from '@/lib/planner';
import type { MapPlace } from '@/lib/road-places';
import type { TripStop } from '@/lib/types';

/** "Вибрати на карті" of the day plan: the planner's map in a window of its own. */
export function ParkingMapModal({
  truck,
  stops,
  parkings,
  onAdd,
  onRemove,
  onClose,
}: {
  truck: BoardTruck;
  /** Stops of the current trip, in order. */
  stops: TripStop[];
  /** Parkings already in the plan's form. */
  parkings: ParkingDraft[];
  onAdd: (p: ParkingDraft) => void;
  onRemove: (p: MapPlace) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const back = useRef<(() => boolean) | null>(null);
  const { loading } = useMapNotes(mapNoteKeys(truck.id, stops));
  return (
    <Modal
      visible
      animationType="slide"
      onRequestClose={() => {
        if (!back.current?.()) onClose();
      }}
    >
      <View style={[styles.root, { backgroundColor: c.background }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: c.card, borderBottomColor: c.border, paddingTop: insets.top + Spacing.xs },
          ]}
        >
          <Text accessibilityRole="header" style={[styles.title, { color: c.foreground }]} numberOfLines={1}>
            {t('planner.parkingMap.title')}
          </Text>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('planner.phone.close')}
            style={styles.close}
          >
            <Ionicons name="close" size={25} color={c.foreground} />
          </Pressable>
        </View>
        {loading ? (
          <ActivityIndicator color={c.primary} style={styles.root} />
        ) : (
          <RouteMap
            truckId={truck.id}
            loaded={truck.trip?.loaded ?? false}
            stops={stops}
            head={
              <View style={styles.head}>
                <LicensePlate small plate={truck.plate} />
                <Text style={[styles.trip, { color: c.foreground }]} numberOfLines={1}>
                  {truck.trip?.title ?? t('planner.map.noTrip')}
                </Text>
              </View>
            }
            parkings={parkings}
            onAdd={onAdd}
            onRemove={onRemove}
            onDone={onClose}
            listOpen
            backRef={back}
          />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: Spacing.lg,
    paddingRight: Spacing.sm,
    paddingBottom: Spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 46 },
  trip: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '700' },
});
