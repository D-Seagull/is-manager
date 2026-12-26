import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { FlowIcon } from '@/components/planner/flow-icons';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTripHistory } from '@/hooks/use-planner';
import { formatDate, formatDateTime, formatTime } from '@/lib/format-date';
import { FLOW_STEPS, flowSteps, type FlowStep } from '@/lib/planner';

const TONE: Record<FlowStep, string> = {
  ASSIGNED: '#3B82F6',
  ACCEPTED: '#16A34A',
  TO_LOADING: '#D97706',
  AT_LOADING: '#EA580C',
  LOADED: '#8B5CF6',
  TO_UNLOADING: '#D97706',
  AT_UNLOADING: '#EA580C',
  DELIVERED: '#0D9488',
};
const SIZE = 30;

/** "11:21" today, "19.12" another day. */
function short(iso: string): string {
  return new Date(iso).toDateString() === new Date().toDateString()
    ? formatTime(iso, { hour: '2-digit', minute: '2-digit' })
    : formatDate(iso, { day: '2-digit', month: '2-digit' });
}

/** A ring that breathes around the current step. */
function Pulse({ color }: { color: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withRepeat(withTiming(1, { duration: 1400 }), -1, false, undefined, ReduceMotion.System));
    return () => cancelAnimation(p);
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - p.get()), transform: [{ scale: 1 + p.get() * 0.45 }] }));
  return <Animated.View pointerEvents="none" style={[styles.pulse, { backgroundColor: color }, style]} />;
}

/**
 * The order's way across the top of the truck: eight fixed steps, the passed
 * ones in colour with when they were reached, the current one pulsing. A tap
 * names a step and tells its exact time.
 */
export function StatusRail({ tripId }: { tripId: string }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const { data } = useTripHistory(tripId);
  const [picked, setPicked] = useState<FlowStep | null>(null);
  const steps = data ? flowSteps(data) : FLOW_STEPS.map((step) => ({ step, state: 'ahead' as const, at: null }));
  const told = steps.find((s) => s.step === picked);

  return (
    <View
      accessibilityLabel={t('planner.statusHistory')}
      style={[styles.root, { backgroundColor: c.card, borderBottomColor: c.border }]}
    >
      <View style={styles.row}>
        {steps.map((s, i) => {
          const ahead = s.state === 'ahead';
          const label = t(`planner.flow.${s.step}`);
          return (
            <Pressable
              key={s.step}
              onPress={() => setPicked(picked === s.step ? null : s.step)}
              accessibilityRole="button"
              accessibilityLabel={s.at ? `${label}, ${formatDateTime(s.at)}` : label}
              accessibilityState={{ selected: s.state === 'current' }}
              style={styles.step}
            >
              {/* the line to the next step */}
              {i < steps.length - 1 ? (
                <View
                  style={[
                    styles.line,
                    { borderColor: c.border, borderStyle: steps[i + 1].state === 'ahead' ? 'dashed' : 'solid' },
                  ]}
                />
              ) : null}
              <View>
                {s.state === 'current' ? <Pulse color={TONE[s.step]} /> : null}
                <View
                  style={[
                    styles.circle,
                    ahead
                      ? { backgroundColor: c.card, borderWidth: 1.5, borderColor: `${c.mutedForeground}66` }
                      : { backgroundColor: TONE[s.step] },
                  ]}
                >
                  <FlowIcon
                    step={s.step}
                    color={ahead ? c.mutedForeground : '#fff'}
                    cut={ahead ? c.card : TONE[s.step]}
                  />
                </View>
              </View>
              <Text
                numberOfLines={1}
                style={[
                  styles.time,
                  s.state === 'current'
                    ? { color: c.foreground, fontWeight: '700' }
                    : { color: c.mutedForeground },
                ]}
              >
                {s.at ? short(s.at) : ' '}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {told ? (
        <Text accessibilityLiveRegion="polite" style={[styles.told, { color: c.foreground }]}>
          {t(`planner.flow.${told.step}`)}
          {told.at ? ` · ${formatDateTime(told.at)}` : ''}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: Spacing.xs, paddingTop: Spacing.sm, paddingBottom: Spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row' },
  step: { flex: 1, alignItems: 'center', gap: 2 },
  line: { position: 'absolute', top: SIZE / 2 - 1, left: '50%', width: '100%', height: 0, borderTopWidth: 1.5 },
  circle: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  pulse: { position: 'absolute', width: SIZE, height: SIZE, borderRadius: SIZE / 2 },
  time: { fontSize: 11, fontVariant: ['tabular-nums'] },
  told: { fontSize: 13, textAlign: 'center', paddingVertical: Spacing.xs },
});
