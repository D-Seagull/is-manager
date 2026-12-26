import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardPaddingView } from '@/components/keyboard-padding-view';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { bottomBarPadding } from '@/lib/insets';

/**
 * iOS won't open a modal or an alert while another modal is still closing:
 * what a sheet's row opens next has to wait for the sheet to go.
 */
export const afterSheet = (fn: () => void) => void setTimeout(fn, 350);

/** Bottom sheet of the planner: title, optional second line, content. */
export function Sheet({
  open,
  onClose,
  title,
  sub,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  sub?: string;
  children: ReactNode;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  // The Modal draws edge-to-edge on Android: pad past the nav bar.
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal transparent visible={open} animationType="fade" onRequestClose={onClose}>
      <KeyboardPaddingView style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <View style={styles.backdrop} />
        </Pressable>
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: c.card, maxHeight: height * 0.85, paddingBottom: bottomBarPadding(insets, Spacing.md) },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: c.border }]} />
          <View style={styles.head}>
            <Text accessibilityRole="header" style={[styles.title, { color: c.foreground }]}>
              {title}
            </Text>
            {sub ? (
              <Text style={[styles.sub, { color: c.mutedForeground }]} numberOfLines={2}>
                {sub}
              </Text>
            ) : null}
          </View>
          {children}
        </View>
      </KeyboardPaddingView>
    </Modal>
  );
}

/** A row of a sheet: a mark on the left, a title, a hint under it. */
export function SheetItem({
  left,
  title,
  sub,
  right,
  color,
  disabled,
  selected,
  onPress,
}: {
  left?: ReactNode;
  title: string;
  sub?: string;
  right?: ReactNode;
  color?: string;
  disabled?: boolean;
  selected?: boolean;
  onPress: () => void;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      style={({ pressed }) => [styles.item, { backgroundColor: pressed || selected ? c.muted : 'transparent' }]}
    >
      <View style={styles.left}>{left}</View>
      <View style={styles.fill}>
        <Text style={[styles.itemTitle, { color: color ?? c.foreground }]}>{title}</Text>
        {sub ? <Text style={[styles.sub, { color: c.mutedForeground }]}>{sub}</Text> : null}
      </View>
      {right}
    </Pressable>
  );
}

export function SheetCaption({ children }: { children: string }) {
  const c = Colors[useColorScheme() ?? 'light'];
  return <Text style={[styles.caption, { color: c.mutedForeground }]}>{children}</Text>;
}

export function SheetDivider() {
  const c = Colors[useColorScheme() ?? 'light'];
  return <View style={[styles.divider, { backgroundColor: c.border }]} />;
}

export const Dot = ({ color, size = 12 }: { color: string; size?: number }) => (
  <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
);

export function SearchField({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoFocus?: boolean;
}) {
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <View style={[styles.search, { backgroundColor: c.muted }]}>
      <Ionicons name="search" size={16} color={c.mutedForeground} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.mutedForeground}
        accessibilityLabel={placeholder}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={[styles.searchInput, { color: c.foreground }]}
      />
      {value ? (
        <Pressable onPress={() => onChange('')} hitSlop={10}>
          <Ionicons name="close-circle" size={17} color={c.mutedForeground} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    flexShrink: 1,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.sm,
  },
  grabber: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center' },
  head: { gap: 2, paddingVertical: Spacing.xs },
  title: { fontSize: 17, fontWeight: '700' },
  sub: { fontSize: 13, lineHeight: 18 },
  caption: { fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: Spacing.xs },
  divider: { height: StyleSheet.hairlineWidth },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 48,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.sm,
    marginHorizontal: -Spacing.sm,
    borderRadius: Radius.md,
  },
  left: { width: 24, alignItems: 'center' },
  fill: { flex: 1, minWidth: 0 },
  itemTitle: { fontSize: 15.5 },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.md, minHeight: 44 },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: Spacing.sm },
});
