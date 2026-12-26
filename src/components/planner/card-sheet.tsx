import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { InsetFlatList, InsetScrollView } from '@/components/inset-list';
import { afterSheet, Dot, SearchField, Sheet, SheetCaption, SheetDivider, SheetItem } from '@/components/planner/sheet';
import { COLUMN_COLOR } from '@/components/planner/tones';
import { RepairIcon } from '@/components/repair-icon';
import { TRIP_STAGES, TRIP_STATUS_COLORS, type TripStage } from '@/constants/trip-status';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { CompanyUser } from '@/hooks/use-company-users';
import { fullName } from '@/lib/format';
import { BOARD_COLUMNS, boardMove, boardStage, displayColumn, type BoardColumn, type BoardTruck } from '@/lib/planner';

export type CardSheetView = 'move' | 'status' | 'handover';

/**
 * What a card's long press ("Перемістити…") and its status badge open, plus
 * the teamlead's list of managers — one sheet, so one never opens over
 * another. What a pick does is the board's business.
 */
export function CardSheet({
  truck,
  view,
  managers,
  boardTrucks,
  onView,
  onClose,
  onMove,
  onStage,
  onRepair,
  onReassign,
  onOrder,
  onHandOver,
}: {
  truck: BoardTruck;
  view: CardSheetView;
  /** Whom a teamlead can hand the truck to; undefined = not a teamlead. */
  managers?: CompanyUser[];
  /** Every loaded truck, for the managers' counts. */
  boardTrucks: BoardTruck[];
  onView: (view: CardSheetView) => void;
  onClose: () => void;
  onMove: (to: BoardColumn) => void;
  onStage: (stage: TripStage) => void;
  onRepair: (repair: boolean) => void;
  onReassign: () => void;
  onOrder: () => void;
  onHandOver: (manager: CompanyUser) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const from = displayColumn(truck);
  const columnName = (col: BoardColumn) => t(`planner.columns.${col}`);
  /** Close first, act after: the action may ask a question or open a screen. */
  const run = (fn: () => void) => () => {
    onClose();
    afterSheet(fn);
  };

  // Every view is the same <Sheet> at the same place: iOS won't open a second
  // modal while the first is closing.
  if (view === 'handover' && managers) {
    return (
      <Sheet
        open
        onClose={onClose}
        title={t('planner.handover.title', { plate: truck.plate })}
        sub={t('planner.phone.nowManager', {
          name: truck.manager ? fullName(truck.manager) : t('planner.team.none'),
        })}
      >
        <HandOver truck={truck} managers={managers} boardTrucks={boardTrucks} onClose={onClose} onPick={onHandOver} />
      </Sheet>
    );
  }

  if (view === 'status' && truck.trip) {
    const current = boardStage(truck.trip);
    return (
      <Sheet open onClose={onClose} title={truck.plate} sub={truck.trip.title}>
        <InsetScrollView bottomGap={0}>
          <SheetCaption>{t('planner.phone.tripStatus')}</SheetCaption>
          {TRIP_STAGES.map((stage) => (
            <SheetItem
              key={stage}
              left={<Dot color={TRIP_STATUS_COLORS[stage].fg} />}
              title={t(`tripStatus.${stage}`)}
              selected={stage === current}
              right={stage === current ? <Ionicons name="checkmark" size={20} color={c.primary} /> : null}
              onPress={stage === current ? onClose : run(() => onStage(stage))}
            />
          ))}
          <SheetDivider />
          <SheetItem
            left={<RepairIcon size={18} color={COLUMN_COLOR.REPAIR} />}
            title={t('truckStatus.REPAIR')}
            right={
              <Ionicons
                name={truck.repair ? 'checkbox' : 'square-outline'}
                size={22}
                color={truck.repair ? c.primary : c.mutedForeground}
              />
            }
            selected={!!truck.repair}
            onPress={run(() => onRepair(!truck.repair))}
          />
        </InsetScrollView>
      </Sheet>
    );
  }

  const hint = (to: BoardColumn): string | undefined => {
    const move = boardMove(truck, to);
    switch (move?.kind) {
      case 'status':
        return t(`planner.phone.hint.${move.status === 'DELIVERED' ? 'finish' : 'status'}`, {
          status: t(`tripStatus.${move.status}`),
        });
      case 'newTask':
        return t('planner.phone.hint.newTask');
      case 'schedule':
        return t('planner.phone.hint.schedule');
      case 'unschedule':
        return t('planner.phone.hint.unschedule');
      case 'repair':
        return truck.trip ? t('planner.phone.hint.repairKept') : undefined;
      case 'repaired':
        return t('planner.phone.hint.repaired');
      default:
        return undefined;
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={truck.plate}
      sub={[truck.trip?.title, t('planner.phone.nowIn', { column: columnName(from) })].filter(Boolean).join(' · ')}
    >
      <InsetScrollView bottomGap={0}>
        <SheetCaption>{t('planner.phone.moveTo')}</SheetCaption>
        {BOARD_COLUMNS.filter((to) => boardMove(truck, to)).map((to) => (
          <SheetItem
            key={to}
            left={<Dot color={COLUMN_COLOR[to]} />}
            title={columnName(to)}
            sub={hint(to)}
            onPress={run(() => onMove(to))}
          />
        ))}
        {truck.repair && truck.trip ? (
          // On a trip the card isn't in "Ремонт", so no column takes the mark off.
          <SheetItem
            left={<RepairIcon size={18} color={c.mutedForeground} />}
            title={t('planner.phone.repairOff')}
            onPress={run(() => onRepair(false))}
          />
        ) : null}
        <SheetDivider />
        {truck.trip ? (
          <SheetItem
            left={<Ionicons name="swap-horizontal" size={20} color={c.mutedForeground} />}
            title={t('planner.phone.giveTrip')}
            onPress={run(onReassign)}
          />
        ) : null}
        <SheetItem
          left={<Ionicons name="reorder-three" size={22} color={c.mutedForeground} />}
          title={t('planner.phone.order')}
          onPress={run(onOrder)}
        />
        {managers ? (
          <SheetItem
            left={<Ionicons name="person-outline" size={19} color={c.mutedForeground} />}
            title={t('planner.phone.giveTruck')}
            right={<Ionicons name="chevron-forward" size={18} color={c.mutedForeground} />}
            onPress={() => onView('handover')}
          />
        ) : null}
      </InsetScrollView>
    </Sheet>
  );
}

/** A teamlead gives the truck (with its open trips) to another manager. */
function HandOver({
  truck,
  managers,
  boardTrucks,
  onClose,
  onPick,
}: {
  truck: BoardTruck;
  managers: CompanyUser[];
  boardTrucks: BoardTruck[];
  onClose: () => void;
  onPick: (manager: CompanyUser) => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<CompanyUser | null>(null);
  const q = query.trim().toLowerCase();
  const people = managers
    .filter((m) => m.isActive && m.id !== truck.manager?.id && fullName(m).toLowerCase().includes(q))
    .sort((a, b) => fullName(a).localeCompare(fullName(b)));

  return (
    <>
      <SearchField value={query} onChange={setQuery} placeholder={t('planner.team.search')} />
      <InsetFlatList
        style={styles.list}
        bottomGap={0}
        keyboardShouldPersistTaps="handled"
        data={people}
        keyExtractor={(m) => m.id}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.mutedForeground }]}>{t('planner.team.notFound')}</Text>
        }
        renderItem={({ item: m }) => (
          <SheetItem
            left={
              <Ionicons
                name={picked?.id === m.id ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={picked?.id === m.id ? c.primary : c.mutedForeground}
              />
            }
            title={fullName(m)}
            sub={t('planner.team.trucks', { count: boardTrucks.filter((x) => x.manager?.id === m.id).length })}
            selected={picked?.id === m.id}
            onPress={() => setPicked(m)}
          />
        )}
      />
      {picked ? (
        <Text style={[styles.note, { color: c.mutedForeground }]}>
          {t('planner.handover.desc', { name: fullName(picked) })}
        </Text>
      ) : null}
      <View style={styles.buttons}>
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          style={[styles.button, { borderColor: c.border, borderWidth: 1 }]}
        >
          <Text style={[styles.buttonText, { color: c.foreground }]}>{t('common.cancel')}</Text>
        </Pressable>
        <Pressable
          disabled={!picked}
          onPress={() => {
            if (!picked) return;
            onPick(picked);
            onClose();
          }}
          accessibilityRole="button"
          accessibilityState={{ disabled: !picked }}
          style={[styles.button, { backgroundColor: c.primary, opacity: picked ? 1 : 0.5 }]}
        >
          <Text style={[styles.buttonText, { color: c.primaryForeground }]}>{t('planner.handover.confirm')}</Text>
        </Pressable>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 0, flexShrink: 1 },
  empty: { paddingVertical: Spacing.lg, textAlign: 'center' },
  note: { fontSize: 13, lineHeight: 18 },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  button: { flex: 1, minHeight: 46, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  buttonText: { fontSize: 15, fontWeight: '700' },
});
