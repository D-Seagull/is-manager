import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** A small-caps heading over a field, with room for something on the right. */
export function Labelled({ label, right, children }: { label: string; right?: ReactNode; children: ReactNode }) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <Text style={[styles.caption, { color: c.mutedForeground }]}>{label}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Input({ style, ...rest }: TextInputProps) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <TextInput
      placeholderTextColor={c.mutedForeground}
      {...rest}
      style={[styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.foreground }, style]}
    />
  );
}

export function Button({
  label,
  icon,
  kind = 'outline',
  disabled,
  busy,
  onPress,
  flex,
}: {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  kind?: 'outline' | 'primary' | 'ghost';
  disabled?: boolean;
  /** Shown by the caller as a spinner in place of the icon. */
  busy?: ReactNode;
  onPress: () => void;
  flex?: number;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  const color = kind === 'primary' ? c.primaryForeground : kind === 'ghost' ? c.primary : c.foreground;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.button,
        flex ? { flex } : null,
        kind === 'primary' && { backgroundColor: c.primary },
        kind === 'outline' && { backgroundColor: c.card, borderColor: c.border, borderWidth: 1 },
        { opacity: disabled ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      {busy || (icon ? <Ionicons name={icon} size={17} color={color} /> : null)}
      <Text style={[styles.buttonText, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  block: { gap: 7 },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  caption: { flex: 1, fontSize: 11.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: 15,
  },
  button: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  buttonText: { fontSize: 15, fontWeight: '600', flexShrink: 1 },
});
