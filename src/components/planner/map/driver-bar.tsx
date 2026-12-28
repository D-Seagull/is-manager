import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Bar, IconButton } from '@/components/planner/map/map-bar';
import { LinkButton } from '@/components/planner/map/map-parts';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { AskState, DriverLocation, useDriverLocation } from '@/hooks/use-driver-location';
import { formatDate, formatTime } from '@/lib/format-date';
import type { LatLng } from '@/lib/road-places';

const HM = { hour: '2-digit', minute: '2-digit' } as const;
const DAY = { day: '2-digit', month: '2-digit' } as const;

/** The time, with the day unless it is today. */
function clockOf(time: number) {
  const day = (d: number) => new Date(d).toDateString();
  return `${day(time) === day(Date.now()) ? '' : `${formatDate(new Date(time), DAY)}, `}${formatTime(time, HM)}`;
}

/** Why nobody can be asked. */
function reasonOf({ driver, allowed, away }: DriverLocation) {
  if (!driver) return 'noDriver';
  if (away) return 'away';
  return allowed ? 'denied' : 'old';
}

/** How the question "where is the driver" goes, over the map. */
export function DriverBar({
  here,
  onShow,
}: {
  here: ReturnType<typeof useDriverLocation>;
  onShow: (at: LatLng) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const { state, data } = here;
  if (!state || !data) return null;
  const { position } = data;
  const time = position ? clockOf(position.time) : '';
  const reason = reasonOf(data);

  const text = (s: AskState): string => {
    switch (s.is) {
      case 'waiting':
        return t(s.way === 'AUTO' ? 'planner.driverPlace.waiting' : 'planner.driverPlace.waitingDriver');
      case 'got':
        return t('planner.driverPlace.got', { time });
      case 'silent':
        if (s.way === 'DRIVER') return t('planner.driverPlace.noAnswer');
        return position ? t('planner.driverPlace.gotOld', { time }) : t('planner.driverPlace.silent');
      case 'no':
        return t(`planner.driverPlace.${reason}`);
      case 'failed':
        return t('planner.driverPlace.failed');
    }
  };
  const canAskDriver = state.is === 'silent' || (state.is === 'no' && reason === 'denied');
  const canShow = !!position && (state.is === 'got' || (state.is === 'silent' && state.way === 'AUTO'));

  return (
    <Bar>
      {state.is === 'waiting' ? <ActivityIndicator size="small" color={c.primary} /> : null}
      <View style={styles.fill}>
        <Text accessibilityLiveRegion="polite" style={[styles.text, { color: c.foreground }]}>
          {text(state)}
        </Text>
        {canShow || canAskDriver ? (
          <View style={styles.row}>
            {canShow ? (
              <LinkButton
                icon="navigate-outline"
                label={t('planner.driverPlace.show')}
                onPress={() => onShow(position!.at)}
              />
            ) : null}
            {canAskDriver ? (
              <LinkButton
                icon="chatbubble-outline"
                label={t('planner.driverPlace.askDriver')}
                onPress={() => here.ask('DRIVER')}
              />
            ) : null}
          </View>
        ) : null}
      </View>
      <IconButton icon="close" label={t('planner.phone.close')} onPress={here.close} />
    </Bar>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0, paddingVertical: 4 },
  text: { fontSize: 14.5, fontWeight: '600' },
  row: { flexDirection: 'row', flexWrap: 'wrap', columnGap: Spacing.lg },
});
