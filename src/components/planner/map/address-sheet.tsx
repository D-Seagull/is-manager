import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  // eslint-disable-next-line no-restricted-imports -- height-capped content of a sheet; the sheet pads past the nav bar
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { Button, Input } from '@/components/planner/form-parts';
import { Sheet, SheetItem } from '@/components/planner/sheet';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useFindAddress, type FoundPlace } from '@/hooks/use-road-places';

/** An address, a postcode, coordinates or a Google Maps link → a place picked from the matches. */
export function AddressSheet({
  title,
  initial = '',
  onPick,
  onPointAtMap,
  onClose,
}: {
  title: string;
  initial?: string;
  onPick: (p: FoundPlace) => void;
  onPointAtMap: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [text, setText] = useState(initial);
  const [found, setFound] = useState<FoundPlace[] | null>(null);
  const find = useFindAddress();

  const pick = (p: FoundPlace) => {
    onPick(p);
    onClose();
  };
  const search = () => {
    const query = text.trim();
    if (query.length < 2 || find.isPending) return;
    find.mutate(query, {
      onSuccess: (list) => (list.length === 1 ? pick(list[0]) : setFound(list)),
      onError: () => setFound([]),
    });
  };

  return (
    <Sheet open onClose={onClose} title={title}>
      <Input
        value={text}
        onChangeText={(v) => {
          setText(v);
          setFound(null);
        }}
        autoFocus
        autoCorrect={false}
        maxLength={2000}
        returnKeyType="search"
        onSubmitEditing={search}
        placeholder={t('planner.map.addressPlaceholder')}
        accessibilityLabel={title}
      />
      <Button
        kind="primary"
        icon="search"
        label={t('planner.map.find')}
        disabled={text.trim().length < 2 || find.isPending}
        busy={find.isPending ? <ActivityIndicator size="small" color={c.primaryForeground} /> : undefined}
        onPress={search}
      />
      {found?.length === 0 ? (
        <Text accessibilityRole="alert" style={[styles.none, { color: c.mutedForeground }]}>
          {t('planner.map.addressNotFound')}
        </Text>
      ) : null}
      {found?.length ? (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          {found.map((p) => (
            <SheetItem
              key={`${p.at}`}
              left={<Ionicons name="location-outline" size={19} color={c.mutedForeground} />}
              title={p.label}
              onPress={() => pick(p)}
            />
          ))}
        </ScrollView>
      ) : null}
      <Button
        icon="location-outline"
        label={t('planner.parkingMap.showOnMap')}
        onPress={() => {
          onClose();
          onPointAtMap();
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  none: { fontSize: 14, lineHeight: 20, paddingVertical: Spacing.xs },
  list: { flexGrow: 0, flexShrink: 1 },
});
