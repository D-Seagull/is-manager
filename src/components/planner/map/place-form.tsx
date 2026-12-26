import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Input } from '@/components/planner/form-parts';
import { FACTS, FactsPicker } from '@/components/planner/map/map-parts';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSavePlace } from '@/hooks/use-road-places';
import type { Category } from '@/lib/road-places';

/** Same limit as the server's. */
export const NOTE_MAX = 500;

/** Save a place for the whole company: one found on the map, or a new one. */
export function PlaceForm({
  initial,
  position,
  onPosition,
  onPointAtMap,
  onDone,
}: {
  initial: { name: string; category: Category; guarded: boolean };
  /** Coordinates or a Google Maps link. */
  position: string;
  /** Only for a new place: a found one stays where it is. */
  onPosition?: (text: string) => void;
  onPointAtMap?: () => void;
  /** The saved parking and what to say about it; null = cancelled. */
  onDone: (saved: { id: string; text: string } | null) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [name, setName] = useState(initial.name);
  const [category, setCategory] = useState(initial.category);
  const [note, setNote] = useState('');
  const save = useSavePlace();

  const submit = () => {
    if (!position.trim() || save.isPending) return;
    const facts = category === 'unknown' ? { kind: 'PARKING' as const, fee: null } : FACTS[category];
    save.mutate(
      {
        position: position.trim(),
        name: name.trim() || t('planner.parkingMap.defaultName'),
        guarded: initial.guarded,
        note,
        ...facts,
      },
      {
        onSuccess: ({ created, parking }) =>
          onDone({
            id: parking.id,
            text: created
              ? t('planner.dayPlan.parkingSaved')
              : t('planner.parkingMap.alreadySaved', { name: parking.name }),
          }),
        onError: () => Alert.alert(t(onPosition ? 'planner.parkingMap.saveFailed' : 'planner.parkingMap.placeFailed')),
      },
    );
  };

  return (
    <View style={styles.form}>
      {onPosition ? (
        <>
          <Text style={[styles.label, { color: c.mutedForeground }]}>{t('planner.parkingMap.position')}</Text>
          <View style={styles.row}>
            <Input
              style={styles.fill}
              value={position}
              maxLength={2000}
              placeholder="48.74, 7.36"
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={onPosition}
              accessibilityLabel={t('planner.parkingMap.position')}
            />
            <Pressable
              onPress={onPointAtMap}
              accessibilityRole="button"
              accessibilityLabel={t('planner.parkingMap.showOnMap')}
              style={[styles.pin, { borderColor: c.border }]}
            >
              <Ionicons name="location-outline" size={20} color={c.foreground} />
            </Pressable>
          </View>
        </>
      ) : null}
      <Text style={[styles.label, { color: c.mutedForeground }]}>{t('planner.parkingMap.saveName')}</Text>
      <Input
        value={name}
        maxLength={90}
        placeholder={t('planner.parkingMap.defaultName')}
        onChangeText={setName}
        accessibilityLabel={t('planner.parkingMap.saveName')}
      />
      <FactsPicker value={category} onChange={setCategory} />
      <Input
        value={note}
        maxLength={NOTE_MAX}
        multiline
        style={styles.note}
        placeholder={t('planner.parkingMap.notePlaceholder')}
        accessibilityLabel={t('planner.parkingMap.note')}
        onChangeText={setNote}
      />
      <View style={styles.row}>
        <Button flex={1} label={t('common.cancel')} onPress={() => onDone(null)} />
        <Button
          flex={1}
          kind="primary"
          label={t('common.save')}
          disabled={!position.trim() || save.isPending}
          busy={save.isPending ? <ActivityIndicator size="small" color={c.primaryForeground} /> : undefined}
          onPress={submit}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  fill: { flex: 1, minWidth: 0 },
  label: { fontSize: 13 },
  pin: { width: 46, height: 46, borderWidth: 1, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  note: { minHeight: 66, textAlignVertical: 'top' },
});
