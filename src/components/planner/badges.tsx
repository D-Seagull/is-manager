import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { amber, red } from '@/components/planner/tones';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { idleHours, type BoardTruck } from '@/lib/planner';
import { truckStats } from '@/lib/planner-scope';

export function Tag({ fg, bg, icon, children }: { fg: string; bg: string; icon?: ReactNode; children: string }) {
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      {icon}
      <Text style={[styles.text, { color: fg }]} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** "Стоїть 6 год" / "Стоїть 3 дн": a truck standing long without a task; nothing otherwise. */
export function IdleTag({ truck, now }: { truck: BoardTruck; now: string }) {
  const { t } = useTranslation();
  const tone = amber(useColorScheme() ?? 'light');
  const hours = idleHours(truck, now);
  if (hours === null) return null;
  return (
    <Tag fg={tone.fg} bg={tone.bg}>
      {hours >= 48
        ? t('planner.idleForDays', { days: Math.floor(hours / 24) })
        : t('planner.idleFor', { hours })}
    </Tag>
  );
}

/** "2 вільні", "1 запізнюється": what needs an eye among these trucks. */
export function StatTags({ trucks }: { trucks: BoardTruck[] }) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const { free, late } = truckStats(trucks);
  return (
    <View style={styles.row}>
      {free > 0 ? (
        <Tag fg={amber(scheme).fg} bg={amber(scheme).bg}>
          {t('planner.team.free', { count: free })}
        </Tag>
      ) : null}
      {late > 0 ? (
        <Tag fg={red(scheme).fg} bg={red(scheme).bg}>
          {t('planner.team.late', { count: late })}
        </Tag>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4, flexShrink: 0 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, maxWidth: '100%' },
  text: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
});
