import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Button, Input } from '@/components/planner/form-parts';
import { FACTS, FactsPicker, LinkButton } from '@/components/planner/map/map-parts';
import { NOTE_MAX, PlaceForm } from '@/components/planner/map/place-form';
import { amber } from '@/components/planner/tones';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { PlaceFacts } from '@/hooks/use-road-places';
import { formatCoords, type MapPlace } from '@/lib/road-places';

/** Names and facts of a place in words, the same in the list and on its card. */
export function usePlaceText(fromTruck: boolean, onRoute: boolean) {
  const { t } = useTranslation();
  const kindOf = (p: MapPlace) =>
    t(p.restArea ? 'planner.parkingMap.restArea' : `planner.parkingMap.single.${p.category}`);
  return {
    kindOf,
    title: (p: MapPlace) => p.name || kindOf(p),
    facts: (p: MapPlace) =>
      [
        onRoute
          ? t(fromTruck ? 'planner.parkingMap.fromTruck' : 'planner.parkingMap.fromStart', { km: Math.round(p.atKm) })
          : null,
        t('planner.parkingMap.aside', { km: p.offKm < 1 ? '<1' : Math.round(p.offKm) }),
        p.capacity ? t('planner.parkingMap.capacity', { count: p.capacity }) : null,
        p.guarded ? t('planner.dayPlan.guarded') : null,
      ]
        .filter(Boolean)
        .join(' · '),
  };
}
export type PlaceText = ReturnType<typeof usePlaceText>;

/** The chosen parking: what is known, what people say, what to do with it. */
export function PlaceCard({
  place,
  text,
  busy,
  deleting,
  pick,
  onTell,
  onVia,
  onCloseUp,
  onDelete,
  onSaved,
}: {
  place: MapPlace;
  text: PlaceText;
  busy: boolean;
  deleting: boolean;
  /** Into the plan or out of it; missing = this person doesn't plan the truck. */
  pick?: { label: string; on: boolean; disabled: boolean; onPress: () => void };
  onTell: (said: Partial<PlaceFacts>) => Promise<boolean>;
  /** Missing = there is no route yet. */
  onVia?: () => void;
  onCloseUp: () => void;
  onDelete: () => void;
  onSaved: (saved: { id: string; text: string }) => void;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const [saving, setSaving] = useState(false);
  const has = (a: string) => place.amenities.includes(a);
  const more = [
    place.confirmed ? t('planner.parkingMap.confirmedOne') : null,
    place.name ? text.kindOf(place) : null,
    place.restArea && place.fee !== null ? t(`planner.parkingMap.category.${place.category}`).toLowerCase() : null,
    has('toilets') ? t('planner.parkingMap.toilets') : null,
    has('shower') ? t('planner.parkingMap.shower') : null,
    place.openingHours,
  ].filter(Boolean);

  return (
    <View style={styles.card}>
      <View style={styles.texts}>
        <Text style={[styles.small, { color: c.mutedForeground }]}>{text.facts(place)}</Text>
        {more.length ? <Text style={[styles.small, { color: c.mutedForeground }]}>{more.join(' · ')}</Text> : null}
        {!place.confirmed && (place.restArea || place.category === 'industrial') ? (
          <Text style={[styles.small, { color: amber(scheme).fg }]}>{t('planner.parkingMap.notConfirmed')}</Text>
        ) : null}
      </View>
      {saving ? (
        <PlaceForm
          initial={{ name: place.name, category: place.category, guarded: place.guarded }}
          position={formatCoords(place)}
          onDone={(saved) => {
            setSaving(false);
            if (saved) onSaved(saved);
          }}
        />
      ) : (
        <>
          <FactsPicker value={place.category} disabled={busy} onChange={(x) => void onTell(FACTS[x])} />
          <PlaceNote note={place.note} disabled={busy} onSave={(note) => onTell({ note })} />
          {onVia || pick ? (
            <View style={styles.row}>
              {onVia ? (
                <Button
                  flex={1}
                  kind={pick ? 'outline' : 'primary'}
                  icon="git-branch-outline"
                  label={t('planner.phone.throughIt')}
                  onPress={onVia}
                />
              ) : null}
              {pick ? (
                <Button
                  flex={1.2}
                  kind={pick.on ? 'outline' : 'primary'}
                  icon={pick.on ? 'close' : 'add'}
                  label={pick.label}
                  disabled={pick.disabled}
                  onPress={pick.onPress}
                />
              ) : null}
            </View>
          ) : null}
          <View style={styles.links}>
            <LinkButton label={t('planner.phone.closeUp')} onPress={onCloseUp} />
            <LinkButton
              label="Google Maps"
              onPress={() =>
                void Linking.openURL(
                  `https://www.google.com/maps?q=${encodeURIComponent(formatCoords(place))}`,
                ).catch(() => {})
              }
            />
            {place.confirmed ? null : (
              <LinkButton label={t('planner.parkingMap.savePlace')} onPress={() => setSaving(true)} />
            )}
            {place.canDelete ? (
              <LinkButton
                label={t('planner.phone.delete')}
                color={c.destructive}
                disabled={deleting}
                onPress={onDelete}
              />
            ) : null}
          </View>
        </>
      )}
    </View>
  );
}

/** The comment about a place, for all companies: the text, and a form to change it. */
function PlaceNote({
  note,
  disabled,
  onSave,
}: {
  note: string;
  disabled: boolean;
  onSave: (note: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  /** null = not being written. */
  const [text, setText] = useState<string | null>(null);
  if (text === null) {
    return note ? (
      <Pressable
        onPress={() => setText(note)}
        accessibilityRole="button"
        accessibilityLabel={`${note}. ${t('planner.parkingMap.editNote')}`}
        style={[styles.note, { backgroundColor: c.muted }]}
      >
        <Ionicons name="chatbubble-outline" size={16} color={c.mutedForeground} style={styles.noteIcon} />
        <Text style={[styles.noteText, { color: c.foreground }]}>{note}</Text>
        <Ionicons name="pencil" size={16} color={c.mutedForeground} style={styles.noteIcon} />
      </Pressable>
    ) : (
      <View style={styles.links}>
        <LinkButton icon="chatbubble-outline" label={t('planner.parkingMap.addNote')} onPress={() => setText('')} />
      </View>
    );
  }
  const save = async () => {
    if (text.trim() === note || (await onSave(text.trim()))) setText(null);
  };
  return (
    <View style={styles.texts}>
      <Input
        autoFocus
        multiline
        value={text}
        maxLength={NOTE_MAX}
        style={styles.noteInput}
        placeholder={t('planner.parkingMap.notePlaceholder')}
        accessibilityLabel={t('planner.parkingMap.note')}
        onChangeText={setText}
      />
      <View style={styles.row}>
        <Button flex={1} label={t('common.cancel')} onPress={() => setText(null)} />
        <Button flex={1} kind="primary" label={t('common.save')} disabled={disabled} onPress={() => void save()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: Spacing.md },
  texts: { gap: 4 },
  small: { fontSize: 13.5, lineHeight: 19 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.xl },
  note: { flexDirection: 'row', gap: Spacing.sm, borderRadius: Radius.md, padding: Spacing.md },
  noteIcon: { marginTop: 2 },
  noteText: { flex: 1, fontSize: 14.5, lineHeight: 20 },
  noteInput: { minHeight: 74, textAlignVertical: 'top' },
});
