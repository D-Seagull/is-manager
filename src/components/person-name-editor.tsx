import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useUpdateUserName } from '@/hooks/use-people';
import { apiErrorMessage } from '@/lib/api-error';
import { fullName } from '@/lib/format';

/**
 * The name on a person's card, editable by whoever may manage them (as on the
 * web). The pencil opens first / last name fields; the server refuses a name
 * already taken in the company and says so.
 */
export function PersonNameEditor({
  person,
  canEdit,
  c,
}: {
  person: { id: string; firstName?: string | null; lastName?: string | null };
  canEdit: boolean;
  c: (typeof Colors)['light'];
}) {
  const { t } = useTranslation();
  const update = useUpdateUserName();
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const canSave = !!first.trim() && !update.isPending;

  const startEdit = () => {
    setFirst(person.firstName ?? '');
    setLast(person.lastName ?? '');
    setEditing(true);
  };

  const save = async () => {
    if (!canSave) return;
    const firstName = first.trim();
    const lastName = last.trim() || null;
    if (firstName === (person.firstName ?? '') && lastName === (person.lastName || null)) {
      setEditing(false);
      return;
    }
    try {
      await update.mutateAsync({ id: person.id, firstName, lastName });
      setEditing(false);
    } catch (e) {
      Alert.alert(
        t('common.error', 'Помилка'),
        apiErrorMessage(e, t('settings.errors.saveProfile', 'Не вдалося зберегти')),
      );
    }
  };

  if (!editing) {
    return (
      <View style={styles.row}>
        <Text style={[styles.name, { color: c.foreground }]} numberOfLines={1}>
          {fullName(person) || '—'}
        </Text>
        {canEdit ? (
          <Pressable
            onPress={startEdit}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`${t('common.edit', 'Редагувати')}: ${t('settings.name.title', "Ім'я")}`}
          >
            <Ionicons name="create-outline" size={18} color={c.primary} />
          </Pressable>
        ) : null}
      </View>
    );
  }

  const inputStyle = [styles.input, { backgroundColor: c.background, borderColor: c.border, color: c.foreground }];
  return (
    <View style={{ gap: Spacing.xs }}>
      <TextInput
        value={first}
        onChangeText={setFirst}
        autoFocus
        editable={!update.isPending}
        placeholder={t('settings.name.first', "Ім'я")}
        placeholderTextColor={c.mutedForeground}
        accessibilityLabel={t('settings.name.first', "Ім'я")}
        style={inputStyle}
      />
      <TextInput
        value={last}
        onChangeText={setLast}
        editable={!update.isPending}
        placeholder={t('settings.name.last', 'Прізвище')}
        placeholderTextColor={c.mutedForeground}
        accessibilityLabel={t('settings.name.last', 'Прізвище')}
        style={inputStyle}
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <View style={[styles.row, { justifyContent: 'flex-end', gap: Spacing.md }]}>
        <Pressable
          onPress={() => setEditing(false)}
          disabled={update.isPending}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel', 'Скасувати')}
        >
          <Ionicons name="close" size={24} color={c.mutedForeground} />
        </Pressable>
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { flexShrink: 1, fontSize: 18, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 8, fontSize: 15 },
});
