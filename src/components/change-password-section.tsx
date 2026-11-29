import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Radius, Spacing, ThemeColors } from '@/constants/theme';
import { changePassword } from '@/lib/auth-api';
import { checkNewPassword } from '@/lib/password-policy';
import { useAuthStore } from '@/store/auth';

/**
 * Change password (mirrors the web account page). The server checks the
 * current password and signs every OTHER device out; ours stays signed in.
 */
export function ChangePasswordSection({ colors: c }: { colors: ThemeColors }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const reset = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setError('');
  };

  const submit = async () => {
    if (busy) return;
    setError('');
    const problem = checkNewPassword(next, confirm);
    if (problem === 'short') return setError(t('settings.password.errorShort'));
    if (problem === 'mismatch') return setError(t('settings.password.errorMismatch'));
    setBusy(true);
    try {
      await changePassword(current, next, useAuthStore.getState().refreshToken);
      reset();
      setOpen(false);
      Alert.alert('', t('settings.password.success'));
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setError(msg ? (Array.isArray(msg) ? msg[0] : String(msg)) : t('settings.password.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.foreground }];

  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: c.card, borderColor: c.border, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Ionicons name="key-outline" size={18} color={c.foreground} />
        <Text style={[styles.rowText, { color: c.foreground }]}>{t('settings.password.submit')}</Text>
        <Ionicons name="chevron-forward" size={18} color={c.mutedForeground} />
      </Pressable>
    );
  }

  const canSubmit = !busy && !!current && !!next;

  return (
    <View style={{ gap: Spacing.sm }}>
      <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('settings.password.description')}</Text>
      <TextInput
        style={inputStyle}
        value={current}
        onChangeText={setCurrent}
        placeholder={t('settings.password.current')}
        placeholderTextColor={c.mutedForeground}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
      />
      <TextInput
        style={inputStyle}
        value={next}
        onChangeText={setNext}
        placeholder={t('settings.password.new')}
        placeholderTextColor={c.mutedForeground}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
      />
      <TextInput
        style={inputStyle}
        value={confirm}
        onChangeText={setConfirm}
        placeholder={t('settings.password.confirm')}
        placeholderTextColor={c.mutedForeground}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
      />
      {error ? <Text style={[styles.hint, { color: c.destructive }]}>{error}</Text> : null}
      <View style={styles.buttons}>
        <Pressable
          onPress={() => {
            reset();
            setOpen(false);
          }}
          style={[styles.btn, { borderColor: c.border, borderWidth: 1 }]}
        >
          <Text style={{ color: c.foreground, fontWeight: '600' }}>{t('common.cancel', 'Скасувати')}</Text>
        </Pressable>
        <Pressable
          onPress={submit}
          disabled={!canSubmit}
          style={[styles.btn, { backgroundColor: c.primary, opacity: canSubmit ? 1 : 0.5 }]}
        >
          {busy ? (
            <ActivityIndicator color={c.primaryForeground} />
          ) : (
            <Text style={{ color: c.primaryForeground, fontWeight: '700' }}>{t('settings.password.submit')}</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
    borderRadius: Radius.sm,
    borderWidth: 1,
  },
  rowText: { flex: 1, fontSize: 15 },
  hint: { fontSize: 12 },
  input: {
    borderWidth: 1,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'android' ? 8 : 10,
    fontSize: 15,
  },
  buttons: { flexDirection: 'row', gap: Spacing.sm, justifyContent: 'flex-end' },
  btn: {
    minWidth: 110,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: 11,
    borderRadius: Radius.sm,
  },
});
