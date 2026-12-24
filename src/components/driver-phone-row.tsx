import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useUpdateUserPhone } from '@/hooks/use-people';
import { apiErrorMessage } from '@/lib/api-error';
import { toLoginPhone } from '@/lib/phone';

/**
 * The driver's phone on their card, editable in place (as on the web). The
 * number is their sign-in: after a SIM change they can't get in until a
 * manager updates it here. Tap the number to call, the pencil to edit.
 */
export function DriverPhoneRow({
  driverId,
  phone,
  onCall,
  c,
}: {
  driverId: string;
  phone: string | null;
  onCall: () => void;
  c: (typeof Colors)['light'];
}) {
  const { t } = useTranslation();
  const update = useUpdateUserPhone();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');

  const label = t('login.phone', 'Телефон');
  const next = toLoginPhone(value);
  // An empty field isn't an error yet — just nothing to save.
  const invalid = !next && value.trim() !== '';
  const canSave = !!next && !update.isPending;

  const startEdit = () => {
    setValue(phone ?? '');
    setEditing(true);
  };

  const save = async () => {
    if (!next || update.isPending) return;
    if (next === phone) {
      setEditing(false);
      return;
    }
    try {
      await update.mutateAsync({ id: driverId, phone: next });
      setEditing(false);
    } catch (e) {
      // The server's reason (e.g. the number is already in use).
      Alert.alert(
        t('common.error', 'Помилка'),
        apiErrorMessage(e, t('settings.errors.saveProfile', 'Не вдалося зберегти')),
      );
    }
  };

  if (!editing) {
    return (
      <View style={styles.row}>
        <Pressable onPress={onCall} disabled={!phone} style={styles.info}>
          <Ionicons name="call-outline" size={16} color={c.mutedForeground} />
          <Text style={{ color: c.mutedForeground, fontSize: 13, width: 84 }}>{label}</Text>
          <Text style={{ flex: 1, color: phone ? c.primary : c.mutedForeground, fontSize: 14 }} numberOfLines={1}>
            {phone ?? '—'}
          </Text>
        </Pressable>
        <Pressable
          onPress={startEdit}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`${t('common.edit', 'Редагувати')}: ${label}`}
        >
          <Ionicons name="create-outline" size={18} color={c.primary} />
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.edit}>
      <View style={styles.row}>
        <TextInput
          value={value}
          onChangeText={setValue}
          autoFocus
          editable={!update.isPending}
          keyboardType="phone-pad"
          placeholder="+48501234567"
          placeholderTextColor={c.mutedForeground}
          accessibilityLabel={label}
          style={[
            styles.input,
            { backgroundColor: c.background, borderColor: invalid ? c.destructive : c.border, color: c.foreground },
          ]}
        />
        <Pressable
          onPress={save}
          disabled={!canSave}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.save', 'Зберегти')}
        >
          {update.isPending ? (
            <ActivityIndicator color={c.primary} />
          ) : (
            <Ionicons name="checkmark" size={24} color={canSave ? c.primary : c.mutedForeground} />
          )}
        </Pressable>
        <Pressable
          onPress={() => setEditing(false)}
          disabled={update.isPending}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel', 'Скасувати')}
        >
          <Ionicons name="close" size={24} color={c.mutedForeground} />
        </Pressable>
      </View>
      <Text style={{ fontSize: 12, color: invalid ? c.destructive : c.mutedForeground }}>
        {invalid
          ? t('settings.phone.formatError', 'Введіть у міжнародному форматі, напр. +48501234567')
          : t('drivers.inviteHint', 'Водій входитиме за номером телефону через код із SMS.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 9 },
  edit: { gap: Spacing.xs, paddingVertical: Spacing.xs },
  input: { flex: 1, borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 8, fontSize: 15 },
});
