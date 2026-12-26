import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { LicensePlate } from '@/components/license-plate';
import { IdleTag, Tag } from '@/components/planner/badges';
import { amber, COLUMN_COLOR, green, red } from '@/components/planner/tones';
import { RepairIcon } from '@/components/repair-icon';
import { ListStatusDot } from '@/components/status-dot';
import { TRIP_STATUS_COLORS } from '@/constants/trip-status';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { usePlannerWhen } from '@/hooks/use-planner-when';
import { fullName } from '@/lib/format';
import { formatDate, formatTime } from '@/lib/format-date';
import {
  boardStage,
  idleHours,
  relativeDay,
  windowText,
  type BoardColumn,
  type BoardStop,
  type BoardTruck,
} from '@/lib/planner';
import { hasStopName, stopColor, stopLabel } from '@/lib/stop-types';
import { REPAIR_COLOR, truckStatusStyle } from '@/lib/truck-status';
import { localDay } from '@/lib/day-plan';

const HM = { hour: '2-digit', minute: '2-digit' } as const;

function StopLine({ stop, now }: { stop: BoardStop; now: string }) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const when = usePlannerWhen(now);
  const place = hasStopName(stop.type) && stop.type !== 'PARKING' ? null : stop.address;
  const rest = [when(stop.windowDate, windowText(stop)), place].filter(Boolean).join(' · ');
  return (
    <Text style={[styles.small, { color: c.mutedForeground }]} numberOfLines={2}>
      <Text style={{ color: stopColor(stop.type), fontWeight: '700' }}>{stopLabel(stop, t)}</Text>
      {rest ? ` · ${rest}` : ''}
    </Text>
  );
}

/**
 * One truck on the board, the web card's twin: plate and status, driver, trip
 * and its next stop, the last message, what needs an eye, two buttons.
 */
export const BoardCard = memo(function BoardCard({
  truck,
  column,
  now,
  unread,
  managerName,
  canPlan,
  onOpen,
  onMenu,
  onStatus,
  onNewTask,
  onPlan,
}: {
  truck: BoardTruck;
  column: BoardColumn;
  now: string;
  unread: number;
  /** Several managers' trucks on the board: whose this one is. */
  managerName?: string;
  canPlan: boolean;
  onOpen: (truck: BoardTruck) => void;
  onMenu: (truck: BoardTruck) => void;
  onStatus: (truck: BoardTruck) => void;
  onNewTask: (truck: BoardTruck) => void;
  onPlan: (truck: BoardTruck) => void;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const when = usePlannerWhen(now);
  const { trip, driver, lastMessage: msg } = truck;
  const stage = trip ? boardStage(trip) : null;
  const idle = idleHours(truck, now) !== null;
  const idleRepair = truck.repair && !trip;
  const free = truckStatusStyle('AVAILABLE');
  const badge = stage
    ? { label: t(`tripStatus.${stage}`), ...TRIP_STATUS_COLORS[stage] }
    : idleRepair
      ? { label: t('truckStatus.REPAIR'), bg: REPAIR_COLOR.tint, fg: REPAIR_COLOR.fg, border: REPAIR_COLOR.border }
      : { label: t('planner.columns.FREE'), bg: free.bg, fg: free.fg, border: c.border };
  const surface = idleRepair
    ? { backgroundColor: scheme === 'dark' ? '#2B1C1E' : '#FDF1F0', borderColor: REPAIR_COLOR.border }
    : idle
      ? { backgroundColor: amber(scheme).card, borderColor: amber(scheme).border }
      : { backgroundColor: c.card, borderColor: trip?.late ? red(scheme).border : c.border };
  const msgAt = msg
    ? relativeDay(localDay(msg.createdAt), now) === 'today'
      ? formatTime(msg.createdAt, HM)
      : formatDate(msg.createdAt, { day: '2-digit', month: '2-digit' })
    : '';
  const tags = !!managerName || !!trip?.late || truck.queued > 0 || idle || (truck.repair && !!trip);

  return (
    <View style={[styles.card, surface]}>
      <View style={[styles.stripe, { backgroundColor: truck.repair ? COLUMN_COLOR.REPAIR : COLUMN_COLOR[column] }]} />
      <Pressable
        onPress={() => onOpen(truck)}
        onLongPress={() => onMenu(truck)}
        delayLongPress={350}
        accessibilityRole="button"
        accessibilityHint={t('planner.phone.cardHint')}
        accessibilityActions={[{ name: 'longpress', label: t('planner.phone.moveTo') }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'longpress' && onMenu(truck)}
        style={({ pressed }) => [styles.body, pressed && { opacity: 0.75 }]}
      >
        <View style={styles.top}>
          <LicensePlate plate={truck.plate} />
          {trip ? (
            <Pressable
              onPress={() => onStatus(truck)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`${t('planner.changeStatus')}: ${badge.label}`}
              style={({ pressed }) => [
                styles.badge,
                { backgroundColor: badge.bg, borderColor: badge.border, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
              <Ionicons name="chevron-down" size={12} color={badge.fg} />
            </Pressable>
          ) : (
            <View style={[styles.badge, { backgroundColor: badge.bg, borderColor: badge.border }]}>
              <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
            </View>
          )}
        </View>

        {driver ? (
          <View style={styles.driver}>
            <Text style={[styles.text, { color: c.foreground, flexShrink: 1 }]} numberOfLines={1}>
              {fullName(driver)}
            </Text>
            <ListStatusDot user={driver} size={8} ring={surface.backgroundColor} />
          </View>
        ) : (
          <Text style={[styles.text, { color: c.mutedForeground }]}>{t('planner.noDriver')}</Text>
        )}

        {trip ? (
          <>
            <Text style={[styles.text, { color: c.foreground, fontWeight: '600' }]} numberOfLines={3}>
              {trip.title}
            </Text>
            {trip.nextStop ? <StopLine stop={trip.nextStop} now={now} /> : null}
          </>
        ) : truck.lastDelivery ? (
          <Text style={[styles.small, { color: c.mutedForeground }]} numberOfLines={2}>
            {t('planner.freeSince', {
              when: when(localDay(truck.lastDelivery.at), formatTime(truck.lastDelivery.at, HM)),
            })}
            {truck.lastDelivery.address ? ` · ${truck.lastDelivery.address}` : ''}
          </Text>
        ) : null}

        {msg ? (
          <View style={[styles.msg, { backgroundColor: unread > 0 ? `${c.primary}1F` : c.muted }]}>
            <Ionicons
              name={
                msg.kind === 'voice'
                  ? 'mic-outline'
                  : msg.kind === 'file'
                    ? 'document-text-outline'
                    : 'chatbubble-outline'
              }
              size={14}
              color={c.mutedForeground}
            />
            <Text style={[styles.small, styles.fill, { color: c.foreground }]} numberOfLines={1}>
              <Text style={{ fontWeight: '700' }}>
                {msg.mine ? t('planner.you') : msg.senderName.split(' ')[0]}:{' '}
              </Text>
              {msg.kind === 'voice' ? t('planner.voice') : msg.content}
            </Text>
            <Text style={[styles.tiny, { color: c.mutedForeground }]}>{msgAt}</Text>
            {unread > 0 ? (
              <View style={[styles.unread, { backgroundColor: c.primary }]}>
                <Text style={styles.unreadText}>{unread > 99 ? '99+' : unread}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {tags ? (
          <View style={styles.tags}>
            {managerName ? (
              <Tag
                fg={c.foreground}
                bg={c.muted}
                icon={<Ionicons name="person-outline" size={12} color={c.mutedForeground} />}
              >
                {managerName}
              </Tag>
            ) : null}
            {truck.repair && trip ? (
              <Tag
                fg={red(scheme).fg}
                bg={red(scheme).bg}
                icon={<RepairIcon size={12} color={red(scheme).fg} />}
              >
                {t('truckStatus.REPAIR')}
              </Tag>
            ) : null}
            <IdleTag truck={truck} now={now} />
            {trip?.late ? (
              <Tag fg={red(scheme).fg} bg={red(scheme).bg}>
                {t('planner.late')}
              </Tag>
            ) : null}
            {truck.queued > 0 ? (
              <Tag fg={c.primary} bg={`${c.primary}1F`}>
                {t('planner.queued', { count: truck.queued })}
              </Tag>
            ) : null}
          </View>
        ) : null}
      </Pressable>

      {!trip || canPlan ? (
        <View style={[styles.actions, { borderTopColor: c.border }]}>
          {!trip ? (
            <Pressable
              onPress={() => onNewTask(truck)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.action, pressed && { backgroundColor: `${c.primary}14` }]}
            >
              <Ionicons name="add" size={16} color={c.primary} />
              <Text style={[styles.actionText, { color: c.primary }]}>{t('planner.newTask')}</Text>
            </Pressable>
          ) : null}
          {!trip && canPlan ? <View style={[styles.actionLine, { backgroundColor: c.border }]} /> : null}
          {canPlan ? (
            <Pressable
              onPress={() => onPlan(truck)}
              accessibilityRole="button"
              accessibilityHint={truck.planSent ? t('planner.dayPlan.sentToday') : undefined}
              style={({ pressed }) => [styles.action, pressed && { backgroundColor: `${c.primary}14` }]}
            >
              <Ionicons
                name={truck.planSent ? 'checkmark' : 'time-outline'}
                size={16}
                color={truck.planSent ? green(scheme).fg : c.primary}
              />
              <Text style={[styles.actionText, { color: truck.planSent ? green(scheme).fg : c.primary }]}>
                {t('planner.dayPlan.button')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 13, overflow: 'hidden', paddingLeft: 4 },
  stripe: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  body: { padding: Spacing.md, gap: 6 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 5 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  driver: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { fontSize: 14, lineHeight: 19 },
  small: { fontSize: 13, lineHeight: 18 },
  tiny: { fontSize: 11.5 },
  fill: { flex: 1, minWidth: 0 },
  msg: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 },
  unread: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  unreadText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  actions: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  action: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  actionLine: { width: StyleSheet.hairlineWidth },
  actionText: { fontSize: 13, fontWeight: '600' },
});
