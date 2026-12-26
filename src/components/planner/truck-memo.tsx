import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, StyleSheet, Text, TextInput, View } from 'react-native';

import { amber } from '@/components/planner/tones';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSaveTruckMemo, useTruckMemo } from '@/hooks/use-planner';

const MAX_LENGTH = 4000;
/** Saved this long after the last letter too, not only on leaving the field. */
const PAUSE_MS = 1500;

/**
 * "Нотатка для себе" in the day plan: my private note about the truck for that
 * day, never part of the driver's message. Saves itself. Mount it with a key
 * of truck + day.
 */
export function TruckMemo({ truckId, date }: { truckId: string; date: string }) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const tone = amber(scheme);
  const { data: saved = '', isLoading } = useTruckMemo(truckId, date);
  // What I typed; null = untouched, the saved text shows.
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? saved;
  const [dirty, setDirty] = useState(false);
  const { mutate, isPending, isError, isSuccess } = useSaveTruckMemo(truckId, date);
  // The text not sent yet; the screen may close before it is saved.
  const unsent = useRef<string | null>(null);
  const flush = useRef(() => {});
  useEffect(() => {
    flush.current = () => {
      if (unsent.current === null) return;
      const content = unsent.current;
      unsent.current = null;
      mutate(content);
      setDirty(false);
    };
  }, [mutate]);
  useEffect(() => {
    // The phone may kill an app that went to the background.
    const app = AppState.addEventListener('change', (s) => s !== 'active' && flush.current());
    return () => {
      app.remove();
      flush.current();
    };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => flush.current(), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [dirty, text]);

  const save = () => {
    // A failed save is tried again too.
    if (isError && unsent.current === null) unsent.current = text;
    flush.current();
  };

  return (
    <View style={[styles.root, { backgroundColor: tone.card, borderColor: tone.border }]}>
      <View style={styles.head}>
        <Ionicons name="document-text-outline" size={16} color={tone.fg} />
        <Text style={[styles.title, { color: c.foreground }]}>{t('planner.memo.title')}</Text>
        <Text accessibilityLiveRegion="polite" style={[styles.small, { color: isError ? c.destructive : c.mutedForeground }]}>
          {isPending
            ? t('planner.memo.saving')
            : isError
              ? t('planner.memo.failed')
              : isSuccess && !dirty
                ? t('planner.memo.saved')
                : ''}
        </Text>
      </View>
      <TextInput
        value={text}
        editable={!isLoading}
        maxLength={MAX_LENGTH}
        multiline
        onChangeText={(v) => {
          setTyped(v);
          unsent.current = v;
          setDirty(true);
        }}
        onBlur={save}
        placeholder={t('planner.memo.placeholder')}
        placeholderTextColor={c.mutedForeground}
        accessibilityLabel={t('planner.memo.title')}
        style={[styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.foreground }]}
      />
      <Text style={[styles.small, { color: c.mutedForeground }]}>{t('planner.memo.hint')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: 12, padding: Spacing.md, gap: 7 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 13.5, fontWeight: '700', flex: 1 },
  small: { fontSize: 12 },
  input: {
    minHeight: 46,
    maxHeight: 160,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: 15,
    textAlignVertical: 'top',
  },
});
