import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PanResponder, Pressable, StyleSheet, Text, View, type GestureResponderHandlers } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { bottomBarPadding } from '@/lib/insets';

/** A pull this long opens or closes the panel. */
const PULL = 28;

/** The panel at the map's bottom: pulled up it opens, pulled down it closes. */
export function MapPanel({
  hidden,
  maxHeight,
  title,
  head,
  onUp,
  onDown,
  onClose,
  children,
}: {
  /** Kept with what is typed in it, but out of sight. */
  hidden?: boolean;
  maxHeight: number;
  title?: string;
  /** Instead of the title. */
  head?: ReactNode;
  onUp?: () => void;
  onDown?: () => void;
  onClose?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const on = useRef({ onUp, onDown });
  useEffect(() => {
    on.current = { onUp, onDown };
  });
  const [handlers, setHandlers] = useState<GestureResponderHandlers>();
  useEffect(() => {
    const pan = PanResponder.create({
      // Taps stay with the buttons in the head.
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 8 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -PULL) on.current.onUp?.();
        else if (g.dy > PULL) on.current.onDown?.();
      },
    });
    setHandlers(pan.panHandlers);
  }, []);

  return (
    <View
      style={[
        styles.panel,
        { backgroundColor: c.card, maxHeight, paddingBottom: bottomBarPadding(insets) },
        hidden && styles.hidden,
      ]}
    >
      <View {...handlers} style={styles.top}>
        <View style={[styles.grabber, { backgroundColor: c.border }]} />
        {head ?? (
          <View style={styles.head}>
            <Text accessibilityRole="header" style={[styles.title, { color: c.foreground }]}>
              {title}
            </Text>
            {onClose ? (
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('planner.phone.close')}
                style={styles.close}
              >
                <Ionicons name="close" size={22} color={c.mutedForeground} />
              </Pressable>
            ) : null}
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingHorizontal: Spacing.lg,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: -2 },
  },
  hidden: { display: 'none' },
  top: { paddingTop: Spacing.sm },
  grabber: { width: 38, height: 4, borderRadius: 2, alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, minHeight: 42, paddingTop: Spacing.sm },
  title: { flex: 1, fontSize: 17, lineHeight: 24, fontWeight: '700' },
  close: { width: 34, height: 30, alignItems: 'flex-end', justifyContent: 'center' },
});
