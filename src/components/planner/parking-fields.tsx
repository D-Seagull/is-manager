import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { InsetFlatList } from '@/components/inset-list';
import { Button, Input, Labelled } from '@/components/planner/form-parts';
import { SearchField, Sheet, SheetItem } from '@/components/planner/sheet';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSavedParkings, useSaveParking } from '@/hooks/use-planner';
import { searchSaved, type ParkingDraft, type SavedParking } from '@/lib/day-plan';

/** Saved parkings drawn at once; the search finds the rest. */
const SAVED_SHOWN = 50;

const mapsUrl = (q: string) => `https://www.google.com/maps?q=${encodeURIComponent(q)}`;

/** One parking of the plan: name and coordinates, typed or taken from the saved ones. */
export function ParkingFields({
  value,
  number,
  onChange,
  onRemove,
}: {
  value: ParkingDraft;
  /** Its place in the list; null when it is the only one. */
  number: number | null;
  onChange: (patch: Partial<ParkingDraft>) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [open, setOpen] = useState(false);
  const place = value.coords.trim() || value.name.trim();
  return (
    <Labelled
      label={number ? `${t('planner.dayPlan.parking')} ${number}` : t('planner.dayPlan.parking')}
      right={
        <>
          <Pressable
            onPress={() => setOpen(true)}
            hitSlop={12}
            accessibilityRole="button"
            style={styles.link}
          >
            <Text style={[styles.linkText, { color: c.primary }]}>{t('planner.dayPlan.fromSaved')}</Text>
            <Ionicons name="chevron-down" size={14} color={c.primary} />
          </Pressable>
          {number ? (
            <Pressable
              onPress={onRemove}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={`${t('planner.dayPlan.removeParking')} ${number}`}
            >
              <Ionicons name="close" size={20} color={c.mutedForeground} />
            </Pressable>
          ) : null}
        </>
      }
    >
      <Input
        value={value.name}
        maxLength={120}
        onChangeText={(name) => onChange({ name })}
        placeholder={t('planner.dayPlan.parkingPlaceholder')}
        accessibilityLabel={t('planner.dayPlan.parking')}
      />
      <View style={styles.row}>
        <View style={styles.fill}>
          <Input
            value={value.coords}
            maxLength={80}
            onChangeText={(coords) => onChange({ coords })}
            placeholder={t('planner.dayPlan.coordsPlaceholder')}
            accessibilityLabel={t('planner.dayPlan.coords')}
            autoCorrect={false}
          />
        </View>
        <Button
          icon="location-outline"
          label={t('planner.dayPlan.map')}
          disabled={!place}
          onPress={() => void Linking.openURL(mapsUrl(place)).catch(() => {})}
        />
      </View>
      {open ? <SavedSheet value={value} onChange={onChange} onClose={() => setOpen(false)} /> : null}
    </Labelled>
  );
}

/** The confirmed parkings of all companies; the one typed can join them. */
function SavedSheet({
  value,
  onChange,
  onClose,
}: {
  value: ParkingDraft;
  onChange: (patch: Partial<ParkingDraft>) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const { data: parkings = [], isLoading } = useSavedParkings();
  const saveParking = useSaveParking();
  const [query, setQuery] = useState('');
  const matches = searchSaved(parkings, query);

  const name = value.name.trim();
  const address = value.address.trim();
  const coords = value.coords.trim();
  // Two companies may have places of the same name.
  const isNew =
    !!name &&
    !isLoading &&
    !parkings.some((p) => p.name === name && (p.coords ?? '') === coords && (p.address ?? '') === address);

  const take = (p: SavedParking) => {
    onChange({ name: p.name, address: p.address ?? '', coords: p.coords ?? '', guarded: p.guarded });
    onClose();
  };
  const save = () =>
    saveParking.mutate(
      { name, address: address || null, coords: coords || null, guarded: value.guarded },
      {
        // Somebody's place on the same spot comes back under its own name.
        onSuccess: (p) => {
          onChange({ name: p.name, coords: p.coords ?? '', address: p.address ?? '' });
          onClose();
        },
        onError: () => Alert.alert(t('planner.parkingMap.placeFailed')),
      },
    );

  return (
    <Sheet open onClose={onClose} title={t('planner.phone.savedTitle')}>
      <SearchField value={query} onChange={setQuery} placeholder={t('planner.parkingMap.searchSaved')} />
      <InsetFlatList
        style={styles.list}
        bottomGap={0}
        keyboardShouldPersistTaps="handled"
        data={matches.slice(0, SAVED_SHOWN)}
        keyExtractor={(p) => p.id}
        ListEmptyComponent={
          isLoading ? (
            <ActivityIndicator color={c.primary} style={styles.empty} />
          ) : (
            <Text style={[styles.empty, { color: c.mutedForeground }]}>
              {t(parkings.length ? 'planner.parkingMap.savedNotFound' : 'planner.dayPlan.noSaved')}
            </Text>
          )
        }
        ListFooterComponent={
          matches.length > SAVED_SHOWN ? (
            <Text style={[styles.more, { color: c.mutedForeground }]}>
              {t('planner.parkingMap.savedMore', { shown: SAVED_SHOWN, total: matches.length })}
            </Text>
          ) : undefined
        }
        renderItem={({ item: p }) => (
          <SheetItem
            left={
              <Ionicons
                name={p.kind === 'INDUSTRIAL' ? 'business-outline' : 'bed-outline'}
                size={19}
                color={c.mutedForeground}
              />
            }
            title={p.name}
            sub={p.coords ?? p.address ?? undefined}
            onPress={() => take(p)}
          />
        )}
      />
      <Button
        icon="bookmark-outline"
        label={t('planner.dayPlan.saveParking')}
        disabled={!isNew || saveParking.isPending}
        onPress={save}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: Spacing.sm },
  fill: { flex: 1, minWidth: 0 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  linkText: { fontSize: 13.5, fontWeight: '600' },
  list: { flexGrow: 0, flexShrink: 1 },
  empty: { paddingVertical: Spacing.lg, textAlign: 'center' },
  more: { fontSize: 12.5, paddingVertical: Spacing.sm },
});
