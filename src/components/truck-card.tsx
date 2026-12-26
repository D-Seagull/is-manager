import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CallSheet } from '@/components/call-sheet';
import { ChatAvatar } from '@/components/chat-avatar';
import { ListStatusDot } from '@/components/status-dot';
import { LastSeen } from '@/components/last-seen';
import { LicensePlate } from '@/components/license-plate';
import { TRIP_STAGES, TRIP_STATUS_COLORS, tripStage, type TripStage } from '@/constants/trip-status';
import { RepairIcon } from '@/components/repair-icon';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { type MyTruck, useUpdateTruck } from '@/hooks/use-my-trucks';
import { useTripUnread } from '@/hooks/use-notifications';
import { useConversations } from '@/hooks/use-direct-messages';
import { fullName } from '@/lib/format';
import { bottomBarPadding } from '@/lib/insets';
import { isRepair, REPAIR_COLOR, truckStatusStyle } from '@/lib/truck-status';
import { useUpdateTripStatus } from '@/hooks/use-trips';
import { useUser } from '@/store/auth';

export function TruckCard({
  truck,
  openTab,
  showCall,
  selectionMode,
  selected,
  onToggleSelect,
  onStartSelect,
}: {
  truck: MyTruck;
  openTab?: 'chat' | 'info';
  /** Кнопка дзвінка водію — лише у «Мої вантажівки». */
  showCall?: boolean;
  /** Режим вибору кількох машин (довге натискання вмикає його). */
  selectionMode?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
  onStartSelect?: () => void;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const me = useUser();
  const updateTruck = useUpdateTruck();
  const [callOpen, setCallOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const insets = useSafeAreaInsets();
  // Взяти трак (стати його менеджером) / звільнити — доступно всім у застосунку
  // менеджера (MANAGER/TEAMLEAD/ADMIN), як у вебі.
  const mine = !!me && truck.managerId === me.id;
  const toggleTake = () =>
    updateTruck.mutate({ id: truck.id, data: { managerId: mine ? null : me?.id ?? null } });

  const [copied, setCopied] = useState(false);
  const copyLine = async () => {
    try {
      await Clipboard.setStringAsync(truckCopyLine(truck));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* copy is nice-to-have */
    }
  };

  const activeTrip = truck.trips?.[0];
  const driver = truck.currentDriver;
  const canCall = !!showCall && !!driver?.phone;

  // Unread trip-chat messages on this truck — every trip, as on the web (the
  // list also sorts by this, so a truck that floats up always shows why).
  const { data: tripUnread } = useTripUnread();
  const tripUnreadItem = tripUnread?.items.find((i) => i.truckId === truck.id);
  // My truck without a trip: its chat is the DM with the driver, so that
  // conversation's unread count and last message mark the card instead.
  const { data: conversations } = useConversations();
  const dm =
    mine && !activeTrip && driver
      ? conversations?.find((cv) => cv.user.id === driver.id && cv.unreadCount > 0)
      : undefined;
  const unreadItem = dm
    ? {
        totalUnread: dm.unreadCount,
        latestMessage: { senderName: fullName(dm.user), content: dm.lastMessage?.content ?? '' },
      }
    : tripUnreadItem;
  const unread = unreadItem?.totalUnread ?? 0;
  const hasUnread = unread > 0;
  const latest = hasUnread ? unreadItem?.latestMessage : null;
  // The driver's name is right above the preview — repeat it only when someone
  // else wrote (another manager), where it actually tells you something.
  const sameName = (a?: string | null, b?: string | null) =>
    (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();
  const showSender = !!latest && !sameName(latest.senderName, fullName(driver));
  // Unread → the whole card tinted blue with a blue dot, like the web list.
  const tint = scheme === 'dark' ? '3D' : '2E';
  const tintPressed = scheme === 'dark' ? '52' : '40';

  // Primary badge: active trip status if present (тільки /trucks/my), else the
  // truck's own status (загальний список /trucks).
  let badge: { label: string; bg: string; fg: string };
  // No trip → «Вільна» (repair is a separate flag, shown by the tools mark).
  const truckStyle = truckStatusStyle('AVAILABLE');
  const repair = isRepair(truck);
  const canEditStatus = !selectionMode;
  const canRepair = ['MANAGER', 'TEAMLEAD', 'ADMIN'].includes(me?.role ?? '');
  const updateTrip = useUpdateTripStatus(truck.id);
  const qc = useQueryClient();
  const setRepair = (on: boolean) =>
    updateTruck.mutate({ id: truck.id, data: { status: on ? 'REPAIR' : 'AVAILABLE' } });
  const activeStage = activeTrip ? tripStage(activeTrip) : null;
  const setTripStage = (stage: TripStage) => {
    if (activeTrip && stage !== activeStage) {
      updateTrip.mutate(
        { id: activeTrip.id, stage },
        { onSettled: () => void qc.invalidateQueries({ queryKey: ['trucks-all'] }) },
      );
    }
  };
  if (activeStage) {
    badge = {
      label: t(`tripStatus.${activeStage}`, activeStage),
      bg: TRIP_STATUS_COLORS[activeStage].bg,
      fg: TRIP_STATUS_COLORS[activeStage].fg,
    };
  } else if (repair) {
    // Repair without a trip: the badge itself says «Ремонт».
    badge = { label: t('truckStatus.REPAIR', 'Ремонт'), bg: 'rgba(239,68,68,0.12)', fg: REPAIR_COLOR.fg };
  } else {
    badge = { label: t(truckStyle.key, truckStyle.fallback), bg: truckStyle.bg, fg: truckStyle.fg };
  }
  // Left stripe in the status colour; repair → red. Repair with a trip: only
  // the stripe is red; without one the whole card is.
  const stripe = repair
    ? REPAIR_COLOR.accent
    : activeStage
      ? TRIP_STATUS_COLORS[activeStage].fg
      : truckStyle.accent;
  const idleRepair = repair && !activeTrip;

  return (
    <Pressable
      onLongPress={onStartSelect}
      onPress={() =>
        selectionMode
          ? onToggleSelect?.()
          : router.push({
          pathname: '/(manager)/truck/[truckId]',
          // Мої вантажівки → чат (дефолт), загальний список → інфо.
          params: { truckId: truck.id, plate: truck.plate, ...(openTab ? { tab: openTab } : {}) },
        } as never)
      }
      style={({ pressed }) => [
        styles.card,
        selected
          ? { backgroundColor: `${c.primary}1A`, borderColor: c.primary }
          : hasUnread
          ? {
              backgroundColor: `${c.primary}${pressed ? tintPressed : tint}`,
              borderColor: `${c.primary}A6`,
            }
          : { backgroundColor: pressed ? c.muted : c.card, borderColor: c.border },
        !selected && !hasUnread && idleRepair ? { backgroundColor: REPAIR_COLOR.tint, borderColor: REPAIR_COLOR.border } : null,
        { borderLeftWidth: 4, borderLeftColor: stripe },
      ]}
    >
      <View style={styles.cardTop}>
        {selectionMode && (
          <Ionicons
            name={selected ? 'checkmark-circle' : 'ellipse-outline'}
            size={22}
            color={selected ? c.primary : c.mutedForeground}
          />
        )}
        {hasUnread && <View style={[styles.unreadDot, { backgroundColor: c.primary }]} />}
        {/* Tap the plate → plate + driver copied, «Скопійовано» shows briefly. */}
        <Pressable
          onPress={selectionMode ? onToggleSelect : copyLine}
          hitSlop={6}
          accessibilityLabel={t('trucks.copyPlateDriver', 'Копіювати номер і водія')}
          style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
        >
          <LicensePlate plate={truck.plate} />
        </Pressable>
        {copied ? (
          <View style={[styles.copiedPill, { backgroundColor: c.foreground }]}>
            <Text style={[styles.copiedText, { color: c.background }]}>{t('trucks.copied', 'Скопійовано')}</Text>
          </View>
        ) : repair ? (
          <View accessibilityLabel={t('truckStatus.REPAIR', 'Ремонт')}>
            <RepairIcon size={18} color={REPAIR_COLOR.fg} />
          </View>
        ) : null}
        <View style={styles.badgeWrap}>
        {canEditStatus ? (
          <Pressable
            onPress={() => setStatusOpen(true)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.badge,
              styles.badgeRow,
              { backgroundColor: badge.bg, opacity: pressed ? 0.6 : 1 },
            ]}
            accessibilityLabel={t('truckStatus.pick', 'Статус вантажівки')}
          >
            <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
            <Ionicons name="chevron-down" size={12} color={badge.fg} />
          </Pressable>
        ) : (
          <View style={[styles.badge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.badgeText, { color: badge.fg }]}>{badge.label}</Text>
          </View>
        )}
        </View>
        {unread > 0 && (
          <View style={[styles.unreadBadge, { backgroundColor: c.destructive }]}>
            <Text style={styles.unreadText}>{unread > 99 ? '99+' : unread}</Text>
          </View>
        )}
        <Ionicons name="chevron-forward" size={16} color={c.mutedForeground} />
      </View>

      <View style={styles.driverRow}>
        {driver ? (
          <>
            <View style={styles.driverAvatar}>
              <ChatAvatar user={driver} size={34} />
              <View style={styles.dotWrap}>
                <ListStatusDot user={driver} size={9} ring={c.card} />
              </View>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.driverName, { color: c.foreground }]} numberOfLines={1}>
                {fullName(driver)}
              </Text>
              {/* Unread → the latest message takes the phone's line, so the
                  card keeps its height. */}
              {latest ? (
                <Text style={[styles.driverSub, { color: c.mutedForeground, paddingRight: canCall ? 82 : 40 }]} numberOfLines={1}>
                  {showSender ? (
                    <Text style={{ color: c.foreground, fontWeight: '600' }}>{latest.senderName}: </Text>
                  ) : null}
                  {latest.content}
                </Text>
              ) : driver.phone ? (
                <Text style={[styles.driverSub, { color: c.mutedForeground }]} numberOfLines={1}>
                  {driver.phone}
                </Text>
              ) : null}
              <LastSeen user={driver} always style={[styles.driverSub, { color: c.mutedForeground }]} />
            </View>
          </>
        ) : (
          <>
            <View style={[styles.noDriver, { backgroundColor: c.muted }]}>
              <Ionicons name="person-outline" size={18} color={c.mutedForeground} />
            </View>
            <Text style={[styles.driverSub, { color: c.mutedForeground }]}>
              {t('myTrucks.noDriver', 'Без водія')}
            </Text>
          </>
        )}
      </View>

      {truck.truckNotes && truck.truckNotes.length > 0 ? (
        <View style={[styles.noteWrap, { paddingRight: canCall ? 82 : 40 }]}>
          <View style={[styles.noteChip, { backgroundColor: scheme === 'dark' ? 'rgba(247,144,9,0.16)' : '#FFFAEB' }]}>
            <Ionicons name="build-outline" size={13} color={scheme === 'dark' ? '#FDB022' : '#B54708'} />
            <Text
              style={[styles.noteText, { color: scheme === 'dark' ? '#FDB022' : '#B54708' }]}
              numberOfLines={1}
            >
              {truck.truckNotes[0].content}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Дзвінок водію: телефон / Viber / WhatsApp — ліворуч від кнопки «взяти» */}
      {!selectionMode && canCall && driver?.phone ? (
        <Pressable
          onPress={() => setCallOpen(true)}
          hitSlop={8}
          style={({ pressed }) => [
            styles.callBtn,
            { borderColor: c.border, backgroundColor: c.background, opacity: pressed ? 0.5 : 1 },
          ]}
          accessibilityLabel={t('call.title', 'Зв’язатися')}
        >
          <Ionicons name="call-outline" size={18} color={c.primary} />
        </Pressable>
      ) : null}
      {canCall && driver?.phone ? (
        <CallSheet
          visible={callOpen}
          phone={driver.phone}
          name={fullName(driver)}
          onClose={() => setCallOpen(false)}
        />
      ) : null}

      {canEditStatus ? (
        <Modal transparent visible={statusOpen} animationType="fade" onRequestClose={() => setStatusOpen(false)}>
          <Pressable style={styles.backdrop} onPress={() => setStatusOpen(false)}>
            <Pressable
              style={[styles.sheet, { backgroundColor: c.card, paddingBottom: Math.max(Spacing.xl, bottomBarPadding(insets)) }]}
              onPress={(e) => e.stopPropagation()}
            >
              <Text style={[styles.sheetTitle, { color: c.foreground }]}>
                {t('truckStatus.pick', 'Статус вантажівки')} · {truck.plate}
              </Text>
              {/* Trip stages (when there is a trip), «Вільна» without one, and
                  the repair flag (manager and up) — the same menu as the web. */}
              {activeTrip
                ? TRIP_STAGES.map((st) => {
                    const col = TRIP_STATUS_COLORS[st];
                    const isCurrent = st === activeStage;
                    return (
                      <Pressable
                        key={st}
                        onPress={() => {
                          setTripStage(st);
                          setStatusOpen(false);
                        }}
                        style={({ pressed }) => [
                          styles.sheetItem,
                          { backgroundColor: isCurrent || pressed ? c.muted : 'transparent' },
                        ]}
                      >
                        <View style={{ flex: 1, flexDirection: 'row' }}>
                          <View style={[styles.sheetBadge, { backgroundColor: col.bg, borderColor: col.border }]}>
                            <Text style={[styles.sheetBadgeText, { color: col.fg }]}>{t(`tripStatus.${st}`, st)}</Text>
                          </View>
                        </View>
                        {isCurrent && <Ionicons name="checkmark" size={20} color={c.primary} />}
                      </Pressable>
                    );
                  })
                : (
                  <Pressable
                    onPress={() => {
                      if (repair && canRepair) setRepair(false);
                      setStatusOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.sheetItem,
                      { backgroundColor: !repair || pressed ? c.muted : 'transparent' },
                    ]}
                  >
                    <View style={{ flex: 1, flexDirection: 'row' }}>
                      <View style={[styles.sheetBadge, { backgroundColor: truckStyle.bg, borderColor: truckStyle.accent }]}>
                        <Text style={[styles.sheetBadgeText, { color: truckStyle.fg }]}>{t(truckStyle.key, truckStyle.fallback)}</Text>
                      </View>
                    </View>
                    {!repair && <Ionicons name="checkmark" size={20} color={c.primary} />}
                  </Pressable>
                )}
              {canRepair ? (
                <>
                  <View style={[styles.sheetSep, { backgroundColor: c.border }]} />
                  <Pressable
                    onPress={() => {
                      setRepair(!repair);
                      setStatusOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.sheetItem,
                      { backgroundColor: pressed ? c.muted : 'transparent' },
                    ]}
                  >
                    <View style={{ flex: 1, flexDirection: 'row' }}>
                      <View style={[styles.sheetBadge, styles.badgeRow, { backgroundColor: 'rgba(239,68,68,0.12)', borderColor: REPAIR_COLOR.border }]}>
                        <RepairIcon size={14} color={REPAIR_COLOR.fg} />
                        <Text style={[styles.sheetBadgeText, { color: REPAIR_COLOR.fg }]}>{t('truckStatus.REPAIR', 'Ремонт')}</Text>
                      </View>
                    </View>
                    <Ionicons
                      name={repair ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={repair ? REPAIR_COLOR.fg : c.mutedForeground}
                    />
                  </Pressable>
                </>
              ) : null}
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}

      {/* Взяти / звільнити трак — правий нижній кут */}
      {!selectionMode && (
      <Pressable
        onPress={toggleTake}
        disabled={updateTruck.isPending}
        hitSlop={8}
        style={({ pressed }) => [
          styles.takeBtn,
          { borderColor: c.border, backgroundColor: mine ? `${c.primary}1A` : c.background, opacity: pressed || updateTruck.isPending ? 0.5 : 1 },
        ]}
        accessibilityLabel={mine ? t('trucks.release', 'Звільнити трак') : t('trucks.take', 'Взяти трак')}
      >
        <Ionicons
          name={mine ? 'person-remove-outline' : 'person-add-outline'}
          size={18}
          color={mine ? c.primary : c.mutedForeground}
        />
      </Pressable>
      )}
    </Pressable>
  );
}

/** «AB1234 Іван Петренко» — номер і водій одним рядком для копіювання. */
export function truckCopyLine(truck: MyTruck): string {
  return [truck.plate, fullName(truck.currentDriver)].filter(Boolean).join(' ');
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  unreadDot: { width: 8, height: 8, borderRadius: 4 },
  badgeWrap: { marginLeft: 'auto', position: 'relative', alignItems: 'center' },
  copiedPill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  copiedText: { fontSize: 11, fontWeight: '700' },
  badge: { borderRadius: 8, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  callBtn: { position: 'absolute', right: Spacing.md + 34 + Spacing.sm, bottom: Spacing.md, width: 34, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  takeBtn: { position: 'absolute', right: Spacing.md, bottom: Spacing.md, width: 34, height: 34, borderRadius: 17, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, padding: Spacing.md, paddingBottom: Spacing.xl },
  sheetTitle: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: Spacing.sm, textAlign: 'center' },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.md, paddingVertical: 12, borderRadius: Radius.sm },
  sheetBadge: { borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 10, paddingVertical: 5 },
  sheetBadgeText: { fontSize: 14, fontWeight: '700' },
  sheetSep: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.xs },
  unreadBadge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  unreadText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  driverRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  driverAvatar: { width: 34, height: 34 },
  dotWrap: { position: 'absolute', right: -2, bottom: -2 },
  noDriver: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  driverName: { fontSize: 14, fontWeight: '600' },
  driverSub: { fontSize: 12, marginTop: 1 },
  noteWrap: { flexDirection: 'row' },
  noteChip: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 24,
    borderRadius: 12,
    paddingHorizontal: 10,
  },
  noteText: { flexShrink: 1, fontSize: 12, fontWeight: '600' },
});
