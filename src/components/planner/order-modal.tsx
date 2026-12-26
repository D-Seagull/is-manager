import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderHandlers,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { InsetScrollView } from '@/components/inset-list';
import { LicensePlate } from '@/components/license-plate';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fullName } from '@/lib/format';
import { hasOwnOrder, orderToSave, type BoardColumn, type BoardTruck } from '@/lib/planner';

const ROW = 64;

const moved = (ids: string[], from: number, to: number) => {
  const next = [...ids];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};

/**
 * "Порядок карток" of one column: drag by the handle, "Готово" saves. The
 * parent mounts it when it opens, so the list is the column at that moment.
 */
export function OrderModal({
  column,
  cards,
  onClose,
  onSave,
}: {
  column: BoardColumn;
  /** The whole column (no search), top first. */
  cards: BoardTruck[];
  onClose: () => void;
  /** Card ids to pin, top first; [] = the automatic order again. */
  onSave: (truckIds: string[]) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  // The board refetches meanwhile: keep the cards as they were on opening.
  const [start] = useState(cards);
  const [ids, setIds] = useState(() => cards.map((x) => x.id));
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const dy = useSharedValue(0);
  const byId = new Map(start.map((x) => [x.id, x]));

  const move = (from: number, to: number) => {
    if (to >= 0 && to < ids.length && to !== from) setIds((prev) => moved(prev, from, to));
  };
  const done = () => {
    const order = orderToSave(start, ids, column);
    if (order) onSave(order);
    onClose();
  };

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: c.background }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: c.card, borderBottomColor: c.border, paddingTop: insets.top + Spacing.sm },
          ]}
        >
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
            <Ionicons name="close" size={24} color={c.foreground} />
          </Pressable>
          <Text accessibilityRole="header" style={[styles.title, { color: c.foreground }]} numberOfLines={1}>
            {t('planner.phone.orderTitle', { column: t(`planner.columns.${column}`) })}
          </Text>
          <Pressable onPress={done} hitSlop={10} accessibilityRole="button">
            <Text style={[styles.done, { color: c.primary }]}>{t('planner.phone.done')}</Text>
          </Pressable>
        </View>
        <InsetScrollView insetIOS scrollEnabled={!drag} contentContainerStyle={styles.list}>
          <Text style={[styles.hint, { color: c.mutedForeground }]}>{t('planner.phone.orderHint')}</Text>
          <View style={{ height: ids.length * ROW }}>
            {ids.map((id, i) => {
              const truck = byId.get(id);
              if (!truck) return null;
              const active = drag?.from === i;
              // Rows between the old and the new place give way.
              const shift =
                !drag || active ? 0 : i > drag.from && i <= drag.to ? -ROW : i < drag.from && i >= drag.to ? ROW : 0;
              return (
                <OrderRow
                  key={id}
                  truck={truck}
                  top={i * ROW + shift}
                  dy={dy}
                  active={active}
                  onStart={() => setDrag({ from: i, to: i })}
                  onMove={(y) => {
                    const to = Math.max(0, Math.min(ids.length - 1, i + Math.round(y / ROW)));
                    setDrag((d) => (d && d.to !== to ? { ...d, to } : d));
                  }}
                  onEnd={(y) => {
                    move(i, Math.max(0, Math.min(ids.length - 1, i + Math.round(y / ROW))));
                    setDrag(null);
                  }}
                  onStep={(by) => move(i, i + by)}
                />
              );
            })}
          </View>
          {hasOwnOrder(start, column) ? (
            <Pressable
              onPress={() => {
                onSave([]);
                onClose();
              }}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.reset,
                { borderColor: c.border, backgroundColor: pressed ? c.muted : c.card },
              ]}
            >
              <Ionicons name="refresh" size={17} color={c.foreground} />
              <Text style={{ color: c.foreground, fontSize: 15, fontWeight: '600' }}>{t('planner.order.reset')}</Text>
            </Pressable>
          ) : null}
        </InsetScrollView>
      </View>
    </Modal>
  );
}

function OrderRow({
  truck,
  top,
  dy,
  active,
  onStart,
  onMove,
  onEnd,
  onStep,
}: {
  truck: BoardTruck;
  top: number;
  dy: SharedValue<number>;
  active: boolean;
  onStart: () => void;
  onMove: (y: number) => void;
  onEnd: (y: number) => void;
  onStep: (by: -1 | 1) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  // One responder for the row's life; it calls the handlers of the last render.
  const on = useRef({ onStart, onMove, onEnd });
  useEffect(() => {
    on.current = { onStart, onMove, onEnd };
  });
  const [handlers, setHandlers] = useState<GestureResponderHandlers>();
  useEffect(() => {
    // The list can't take the touch over for scrolling: a responder asks the
    // native scroll view to stay out until the finger is up.
    const pan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dy.set(0);
        on.current.onStart();
      },
      onPanResponderMove: (_e, g) => {
        dy.set(g.dy);
        on.current.onMove(g.dy);
      },
      onPanResponderRelease: (_e, g) => on.current.onEnd(g.dy),
      // Taken over by the system: the row goes back.
      onPanResponderTerminate: () => on.current.onEnd(0),
    });
    setHandlers(pan.panHandlers);
  }, [dy]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: active ? dy.get() : 0 }] }), [active]);

  return (
    <Animated.View style={[styles.rowWrap, { top, zIndex: active ? 2 : 1 }, style]}>
      <View
        style={[
          styles.row,
          { backgroundColor: c.card, borderColor: active ? c.primary : c.border },
          active && styles.lifted,
        ]}
      >
        <View style={styles.text}>
          <View style={styles.line}>
            <LicensePlate plate={truck.plate} />
          </View>
          <Text style={[styles.sub, { color: c.mutedForeground }]} numberOfLines={1}>
            {truck.driver ? fullName(truck.driver) : t('planner.noDriver')}
            {truck.trip ? ` · ${truck.trip.title}` : ''}
          </Text>
        </View>
        <View
          {...handlers}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`${truck.plate}: ${t('planner.phone.order')}`}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'increment' ? -1 : 1)}
          style={styles.handle}
        >
          <Ionicons name="reorder-three" size={26} color={c.mutedForeground} />
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: { flex: 1, fontSize: 17, fontWeight: '700' },
  done: { fontSize: 16, fontWeight: '700' },
  list: { padding: Spacing.md, gap: Spacing.md },
  hint: { fontSize: 13, lineHeight: 18 },
  rowWrap: { position: 'absolute', left: 0, right: 0, height: ROW },
  row: {
    height: ROW - Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingLeft: Spacing.md,
  },
  lifted: { elevation: 6, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 4 } },
  text: { flex: 1, minWidth: 0, gap: 2 },
  line: { flexDirection: 'row' },
  sub: { fontSize: 12.5 },
  handle: { width: 56, height: '100%', alignItems: 'center', justifyContent: 'center' },
  reset: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: Radius.md,
  },
});
