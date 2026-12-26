import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { InsetFlatList } from '@/components/inset-list';
import { StatTags } from '@/components/planner/badges';
import { SearchField, Sheet, SheetItem } from '@/components/planner/sheet';
import { Colors, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { CompanyUser } from '@/hooks/use-company-users';
import type { BoardTruck } from '@/lib/planner';
import { pickablePeople, type PlannerPick } from '@/lib/planner-scope';

type Scope = PlannerPick['scope'];

export const scopeLabelKey = (s: Scope) =>
  s === 'my' ? 'planner.scopeMy' : s === 'team' ? 'planner.team.scope' : 'planner.scopeAll';

/** "Чиї машини": mine, the team's, everyone's. */
export function ScopeSheet({
  scopes,
  value,
  onPick,
  onClose,
}: {
  scopes: { scope: Scope; trucks?: BoardTruck[] }[];
  value: Scope;
  onPick: (scope: Scope) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  return (
    <Sheet open onClose={onClose} title={t('planner.scopeLabel')}>
      {scopes.map(({ scope, trucks }) => (
        <SheetItem
          key={scope}
          left={scope === value ? <Ionicons name="checkmark" size={20} color={c.primary} /> : null}
          title={t(scopeLabelKey(scope))}
          sub={trucks && t('planner.team.trucks', { count: trucks.length })}
          selected={scope === value}
          onPress={() => {
            onPick(scope);
            onClose();
          }}
        />
      ))}
    </Sheet>
  );
}

/** A teamlead looks at the whole team or at one manager's trucks. */
export function ManagerSheet({
  team,
  meId,
  trucks,
  value,
  onPick,
  onClose,
}: {
  team: CompanyUser[];
  meId: string | undefined;
  /** Every truck of the team, for the counts. */
  trucks: BoardTruck[];
  value: string | null;
  onPick: (managerId: string | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const people = pickablePeople(team, trucks, meId, t('planner.team.me'));
  const rows = [
    ...(q ? [] : [{ id: null, name: t('planner.team.whole'), trucks }]),
    ...people.filter((p) => p.name.toLowerCase().includes(q)),
  ];
  return (
    <Sheet open onClose={onClose} title={t('planner.team.pick')}>
      <SearchField value={query} onChange={setQuery} placeholder={t('planner.team.search')} />
      <InsetFlatList
        style={styles.list}
        bottomGap={0}
        keyboardShouldPersistTaps="handled"
        data={rows}
        keyExtractor={(p) => p.id ?? 'all'}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: c.mutedForeground }]}>{t('planner.team.notFound')}</Text>
        }
        renderItem={({ item: p }) => (
          <SheetItem
            left={p.id === value ? <Ionicons name="checkmark" size={20} color={c.primary} /> : null}
            title={p.name}
            sub={t('planner.team.trucks', { count: p.trucks.length })}
            right={<StatTags trucks={p.trucks} />}
            selected={p.id === value}
            onPress={() => {
              onPick(p.id);
              onClose();
            }}
          />
        )}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 0, flexShrink: 1 },
  empty: { paddingVertical: Spacing.lg, textAlign: 'center' },
});
