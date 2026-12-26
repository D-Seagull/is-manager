import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useUpdateUserLanguage } from '@/hooks/use-people';
import { apiErrorMessage } from '@/lib/api-error';
import { bottomBarPadding } from '@/lib/insets';

// The languages the driver app's UI is translated into (is-driver/lib/i18n.ts).
export const DRIVER_APP_LANGUAGES: Record<string, string> = {
  UK: 'Українська',
  EN: 'English',
  PL: 'Polski',
  LT: 'Lietuvių',
  RU: 'Русский',
};

/**
 * The driver's app language on their card, editable (as on the web). The
 * driver app follows it at once — for a driver who can't find or change it
 * on the phone.
 */
export function DriverLanguageRow({
  driverId,
  language,
  c,
}: {
  driverId: string;
  language: string | null;
  c: (typeof Colors)['light'];
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const update = useUpdateUserLanguage();
  const [open, setOpen] = useState(false);
  const label = t('settings.language.title', 'Мова');

  const pick = async (value: string) => {
    setOpen(false);
    if (value === language) return;
    try {
      await update.mutateAsync({ id: driverId, language: value });
    } catch (e) {
      Alert.alert(
        t('common.error', 'Помилка'),
        apiErrorMessage(e, t('settings.errors.saveProfile', 'Не вдалося зберегти')),
      );
    }
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={update.isPending}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={`${t('common.edit', 'Редагувати')}: ${label}`}
      >
        <Ionicons name="language-outline" size={16} color={c.mutedForeground} />
        <Text style={{ color: c.mutedForeground, fontSize: 13, width: 84 }}>{label}</Text>
        <Text style={{ flex: 1, color: c.foreground, fontSize: 14 }} numberOfLines={1}>
          {(language && DRIVER_APP_LANGUAGES[language]) ?? language ?? '—'}
        </Text>
        {update.isPending ? (
          <ActivityIndicator size="small" color={c.primary} />
        ) : (
          <Ionicons name="create-outline" size={18} color={c.primary} />
        )}
      </Pressable>

      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable
            style={[
              styles.sheet,
              { backgroundColor: c.card, paddingBottom: bottomBarPadding(insets, Spacing.sm) + Spacing.xl },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.title, { color: c.foreground }]}>
              {t('settings.language.pick', 'Оберіть мову')}
            </Text>
            {Object.entries(DRIVER_APP_LANGUAGES).map(([value, name]) => {
              const selected = value === language;
              return (
                <Pressable
                  key={value}
                  onPress={() => void pick(value)}
                  style={({ pressed }) => [
                    styles.item,
                    { backgroundColor: selected || pressed ? c.muted : 'transparent' },
                  ]}
                >
                  <Text style={{ fontSize: 15, color: c.foreground }}>{name}</Text>
                  {selected ? <Ionicons name="checkmark" size={20} color={c.primary} /> : <View />}
                </Pressable>
              );
            })}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 9 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    padding: Spacing.md,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: Spacing.sm,
    textAlign: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderRadius: Radius.sm,
  },
});
