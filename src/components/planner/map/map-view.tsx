import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  // eslint-disable-next-line no-restricted-imports -- list of a sheet; the sheet pads past the nav bar
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { LicensePlate } from '@/components/license-plate';
import { RouteMap } from '@/components/planner/map/route-map';
import { SearchField, Sheet, SheetCaption, SheetDivider, SheetItem } from '@/components/planner/sheet';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { mapNoteKeys, useMapNotes } from '@/hooks/use-map-notes';
import { useTripsByTruck } from '@/hooks/use-trips';
import type { ParkingDraft } from '@/lib/day-plan';
import { fullName } from '@/lib/format';
import { matchesBoardTruck, type BoardTruck } from '@/lib/planner';
import { addParking, removeParkingAt } from '@/lib/road-places';
import type { Trip } from '@/lib/types';
import { usePlannerPrefs } from '@/store/planner-prefs';

/** A route of its own, without a truck. */
const NO_TRUCK = '';

const tripName = (x: Pick<Trip, 'title' | 'orderNumber'>) => [x.title, x.orderNumber].filter(Boolean).join(' · ');

/** "Карта" of the planner: a truck's trip on the whole screen, or any route. */
export function MapView({
  trucks,
  canPlan,
  onPlan,
}: {
  trucks: BoardTruck[];
  canPlan: (truck: BoardTruck) => boolean;
  /** Open the truck's day plan with these parkings in it. */
  onPlan: (truck: BoardTruck, parkings: ParkingDraft[]) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const { mapTruck, mapTrip, setMapTruck, setMapTrip } = usePlannerPrefs();
  const truck =
    mapTruck === NO_TRUCK
      ? null
      : (trucks.find((x) => x.id === mapTruck) ?? trucks.find((x) => x.trip) ?? trucks[0] ?? null);
  const { data: trips, isLoading } = useTripsByTruck(truck?.id);
  // The trip on the way first, then those waiting, oldest first.
  const open = useMemo(
    () =>
      (trips ?? [])
        .filter((x) => x.status !== 'DELIVERED' && !x.deletedAt)
        .sort(
          (a, b) =>
            Number(b.id === truck?.trip?.id) - Number(a.id === truck?.trip?.id) ||
            a.createdAt.localeCompare(b.createdAt),
        ),
    [trips, truck?.trip?.id],
  );
  const current = open.find((x) => x.id === mapTrip) ?? open[0];
  const stops = useMemo(() => [...(current?.stops ?? [])].sort((a, b) => a.order - b.order), [current]);
  const tripsLoading = !!truck && isLoading;
  const notes = useMapNotes({ ...mapNoteKeys(truck?.id ?? null, stops), enabled: !tripsLoading });
  const [picking, setPicking] = useState(false);
  /** Parkings ticked for the day plan of this truck and trip, not sent there yet. */
  const key = `${truck?.id ?? 'free'}:${current?.id ?? ''}`;
  const [ticked, setTicked] = useState<{ key: string; list: ParkingDraft[] }>({ key, list: [] });
  const picked = ticked.key === key ? ticked.list : [];
  const setPicked = (list: ParkingDraft[]) => setTicked({ key, list });

  const title = truck ? (current ? tripName(current) : t('planner.map.noTrip')) : t('planner.map.noTruck');

  return (
    <View style={styles.root}>
      {tripsLoading || notes.loading ? (
        <ActivityIndicator color={c.primary} style={styles.root} />
      ) : (
        <RouteMap
          // Its own route per truck and trip.
          key={key}
          truckId={truck?.id ?? null}
          loaded={current?.id === truck?.trip?.id && !!truck?.trip?.loaded}
          stops={stops}
          head={
            <Pressable
              onPress={() => setPicking(true)}
              accessibilityRole="button"
              accessibilityLabel={`${t('planner.phone.mapPick')}: ${[truck?.plate, title].filter(Boolean).join(', ')}`}
              style={styles.head}
            >
              {truck ? <LicensePlate small plate={truck.plate} /> : null}
              <Text style={[styles.title, { color: c.foreground }]} numberOfLines={1}>
                {title}
              </Text>
              <Ionicons name="chevron-down" size={18} color={c.mutedForeground} />
            </Pressable>
          }
          parkings={picked}
          onAdd={truck && canPlan(truck) ? (p) => setPicked(addParking(picked, p)) : undefined}
          onRemove={(p) => setPicked(removeParkingAt(picked, p))}
          onDone={() => {
            if (!truck) return;
            onPlan(
              truck,
              picked.filter((p) => p.coords),
            );
            setPicked([]);
          }}
          onClear={() => setPicked([])}
        />
      )}
      {picking ? (
        <TruckSheet
          trucks={trucks}
          truckId={truck?.id ?? NO_TRUCK}
          trips={open}
          tripId={current?.id}
          onTruck={(id) => {
            setMapTruck(id);
            setPicking(false);
          }}
          onTrip={(id) => {
            setMapTrip(id);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
    </View>
  );
}

function TruckSheet({
  trucks,
  truckId,
  trips,
  tripId,
  onTruck,
  onTrip,
  onClose,
}: {
  trucks: BoardTruck[];
  truckId: string;
  trips: Trip[];
  tripId?: string;
  onTruck: (id: string) => void;
  onTrip: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [query, setQuery] = useState('');
  const tick = <Ionicons name="checkmark" size={20} color={c.primary} />;
  return (
    <Sheet open onClose={onClose} title={t('planner.phone.mapPick')}>
      <SearchField value={query} onChange={setQuery} placeholder={t('planner.phone.findTruck')} />
      <FlatList
        data={trucks.filter((x) => matchesBoardTruck(x, query))}
        keyExtractor={(x) => x.id}
        keyboardShouldPersistTaps="handled"
        style={styles.list}
        ListHeaderComponent={
          query ? undefined : (
            <>
              {trips.length > 1 ? (
                <>
                  <SheetCaption>{t('planner.map.trip')}</SheetCaption>
                  {trips.map((x) => (
                    <SheetItem
                      key={x.id}
                      left={x.id === tripId ? tick : null}
                      title={tripName(x)}
                      selected={x.id === tripId}
                      onPress={() => onTrip(x.id)}
                    />
                  ))}
                  <SheetDivider />
                </>
              ) : null}
              <SheetItem
                left={truckId === NO_TRUCK ? tick : <Ionicons name="map-outline" size={19} color={c.mutedForeground} />}
                title={t('planner.map.noTruck')}
                selected={truckId === NO_TRUCK}
                onPress={() => onTruck(NO_TRUCK)}
              />
            </>
          )
        }
        renderItem={({ item: x }) => (
          <SheetItem
            left={x.id === truckId ? tick : null}
            title={x.plate}
            sub={[x.driver && fullName(x.driver), x.trip?.title].filter(Boolean).join(' · ') || undefined}
            selected={x.id === truckId}
            onPress={() => onTruck(x.id)}
          />
        )}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 46 },
  title: { flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: '700' },
  list: { flexGrow: 0, flexShrink: 1 },
});
