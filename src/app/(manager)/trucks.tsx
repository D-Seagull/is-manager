import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useIsFocused } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
// eslint-disable-next-line no-restricted-imports -- horizontal chip strip, not a vertical list
import { ActivityIndicator, Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SectionHeader } from '@/components/section-header';
import { TruckCard, truckCopyLine } from '@/components/truck-card';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { InsetFlatList } from '@/components/inset-list';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useListBottomPadding } from '@/hooks/use-list-bottom-padding';
import { useActivateTruck, useCreateTruck, useTrucks, useUpdateTruck } from '@/hooks/use-my-trucks';
import { fullName } from '@/lib/format';
import { useUser } from '@/store/auth';

export default function TrucksScreen() {
  const c = Colors[useColorScheme() ?? 'light'];
  const { t } = useTranslation();
  const { data: trucks, isLoading, refetch } = useTrucks();
  const [search, setSearch] = useState('');
  // 'all' | 'none' (no manager) | a manager's id.
  const [managerFilter, setManagerFilter] = useState('all');
  const [createOpen, setCreateOpen] = useState(false);
  const me = useUser();
  const barBottom = useListBottomPadding(Spacing.sm, { ios: true });
  const updateTruck = useUpdateTruck();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);
  const selectionMode = selected.size > 0;
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });


  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused) void refetch();
  }, [isFocused, refetch]);

  // Managers that own at least one truck — the chips of the filter.
  const managerOptions = useMemo(
    () =>
      Array.from(
        new Map(
          (trucks ?? [])
            .filter((tr) => tr.manager)
            .map((tr) => [tr.manager!.id, fullName(tr.manager)] as [string, string]),
        ),
      ).sort((x, y) => x[1].localeCompare(y[1])),
    [trucks],
  );
  // A manager who no longer owns a truck must not leave the filter stuck.
  const activeFilter =
    managerFilter === 'all' ||
    managerFilter === 'none' ||
    managerOptions.some(([id]) => id === managerFilter)
      ? managerFilter
      : 'all';

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (trucks ?? [])
      .filter((tr) => {
        if (activeFilter === 'none') return !tr.managerId;
        if (activeFilter !== 'all') return tr.managerId === activeFilter;
        return true;
      })
      .filter((tr) =>
        !q ||
        tr.plate.toLowerCase().includes(q) ||
        fullName(tr.currentDriver).toLowerCase().includes(q) ||
        (tr.currentDriver?.phone ?? '').toLowerCase().includes(q),
      )
      .sort((a, b) => a.plate.localeCompare(b.plate));
  }, [trucks, search, activeFilter]);

  const picked = list.filter((tr) => selected.has(tr.id));
  const takeSelected = async () => {
    if (!me?.id || busy) return;
    setBusy(true);
    try {
      await Promise.all(
        picked
          .filter((tr) => tr.managerId !== me.id)
          .map((tr) => updateTruck.mutateAsync({ id: tr.id, data: { managerId: me.id } })),
      );
      setSelected(new Set());
    } catch {
      Alert.alert(t('common.error', 'Помилка'));
    } finally {
      setBusy(false);
    }
  };
  const copySelected = async () => {
    try {
      await Clipboard.setStringAsync(picked.map(truckCopyLine).join('\n'));
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1500);
    } catch {
      /* copy is nice-to-have */
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SectionHeader
        title={t('nav.items.trucks', 'Вантажівки')}
        right={
          <Pressable
            onPress={() => setCreateOpen(true)}
            hitSlop={10}
            style={[styles.addBtn, { backgroundColor: c.primary }]}
          >
            <Ionicons name="add" size={20} color={c.primaryForeground} />
          </Pressable>
        }
      />

      <View style={styles.searchWrap}>
        <View style={[styles.searchBox, { backgroundColor: c.muted }]}>
          <Ionicons name="search" size={15} color={c.mutedForeground} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={t('trucks.searchPlaceholder', 'Пошук за номером або водієм…')}
            placeholderTextColor={c.mutedForeground}
            style={[styles.searchInput, { color: c.foreground }]}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={c.mutedForeground} />
            </Pressable>
          )}
        </View>
      </View>

      {managerOptions.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}
        >
          {([
            ['all', t('trucks.filterAll', 'Усі')],
            ['none', t('trucks.filterNone', 'Без менеджера')],
            ...managerOptions,
          ] as [string, string][]).map(([id, label]) => {
            const active = activeFilter === id;
            return (
              <Pressable
                key={id}
                onPress={() => setManagerFilter(id)}
                style={[
                  styles.chip,
                  active
                    ? { backgroundColor: c.primary, borderColor: c.primary }
                    : { backgroundColor: c.card, borderColor: c.border },
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={{ color: active ? c.primaryForeground : c.foreground, fontSize: 13, fontWeight: '600' }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {isLoading ? (
        <View style={styles.center}><ActivityIndicator color={c.primary} /></View>
      ) : list.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ color: c.mutedForeground }}>
            {search ? t('common.noMatches', 'Нічого не знайдено') : t('common.empty', 'Порожньо')}
          </Text>
        </View>
      ) : (
        <InsetFlatList
          data={list}
          keyExtractor={(tr) => tr.id}
          contentContainerStyle={styles.list}
          extraData={selected}
          renderItem={({ item }) => (
            <TruckCard
              truck={item}
              openTab="info"
              selectionMode={selectionMode}
              selected={selected.has(item.id)}
              onToggleSelect={() => toggle(item.id)}
              onStartSelect={() => toggle(item.id)}
            />
          )}
        />
      )}

      {selectionMode && (
        <View style={[styles.bulkBar, { backgroundColor: c.card, borderTopColor: c.border, paddingBottom: barBottom }]}>
          <Text style={{ color: c.foreground, fontWeight: '600', fontSize: 13 }}>
            {t('trucks.selectedCount', { count: selected.size, defaultValue: 'Вибрано: {{count}}' })}
          </Text>
          <View style={styles.bulkActions}>
            <Pressable
              onPress={takeSelected}
              disabled={busy}
              style={[styles.bulkBtn, { backgroundColor: c.primary, opacity: busy ? 0.5 : 1 }]}
            >
              {busy ? (
                <ActivityIndicator color={c.primaryForeground} size="small" />
              ) : (
                <Ionicons name="person-add-outline" size={16} color={c.primaryForeground} />
              )}
              <Text style={{ color: c.primaryForeground, fontWeight: '700', fontSize: 13 }}>
                {t('trucks.takeSelected', 'Взяти вибрані')}
              </Text>
            </Pressable>
            <Pressable
              onPress={copySelected}
              style={[styles.bulkBtn, { borderWidth: 1, borderColor: c.border }]}
            >
              <Ionicons name={copiedAll ? 'checkmark' : 'copy-outline'} size={16} color={c.foreground} />
              <Text style={{ color: c.foreground, fontWeight: '600', fontSize: 13 }}>
                {copiedAll ? t('trucks.copied', 'Скопійовано') : t('trucks.copySelected', 'Скопіювати вибрані')}
              </Text>
            </Pressable>
            <Pressable onPress={() => setSelected(new Set())} hitSlop={8} style={{ padding: 6 }}>
              <Ionicons name="close" size={20} color={c.mutedForeground} />
            </Pressable>
          </View>
        </View>
      )}

      <CreateTruckModal visible={createOpen} onClose={() => setCreateOpen(false)} />
    </View>
  );
}

function CreateTruckModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const c = Colors[useColorScheme() ?? 'light'];
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const createTruck = useCreateTruck();
  const activateTruck = useActivateTruck();
  const [plate, setPlate] = useState('');
  const [saving, setSaving] = useState(false);
  const canSave = plate.trim().length >= 1 && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      await createTruck.mutateAsync({ plate: plate.trim() });
      setPlate('');
      onClose();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: unknown } } })?.response
        ?.data?.message;
      // A duplicate plate comes back nested: message = { code, message, truck }.
      const dup =
        msg && typeof msg === 'object'
          ? (msg as {
              code?: string;
              message?: string;
              truck?: { id: string; plate: string; isActive: boolean };
            })
          : null;
      if (dup?.code === 'TRUCK_PLATE_EXISTS' && dup.truck) {
        const twin = dup.truck;
        if (twin.isActive) {
          Alert.alert(
            t('trucks.duplicateTitle'),
            t('trucks.duplicateBody', { plate: twin.plate }),
          );
        } else {
          Alert.alert(
            t('trucks.duplicateTitle'),
            t('trucks.duplicateDeactivatedBody', { plate: twin.plate }),
            [
              { text: t('common.cancel'), style: 'cancel' },
              {
                text: t('people.activate'),
                onPress: () => {
                  activateTruck.mutate(twin.id);
                  setPlate('');
                  onClose();
                },
              },
            ],
          );
        }
        return;
      }
      Alert.alert(
        t('common.error', 'Помилка'),
        typeof msg === 'string'
          ? msg
          : dup?.message ?? t('trucks.createError', 'Не вдалося додати вантажівку'),
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: c.background }}
        behavior="padding"
      >
        <View
          style={[
            styles.mHeader,
            {
              backgroundColor: c.card,
              borderBottomColor: c.border,
              paddingTop: insets.top + Spacing.xs,
            },
          ]}
        >
          <Pressable onPress={onClose} hitSlop={10} style={{ padding: 4 }}>
            <Ionicons name="close" size={24} color={c.foreground} />
          </Pressable>
          <Text style={[styles.mTitle, { color: c.foreground }]}>
            {t('trucks.addTruck', 'Нова вантажівка')}
          </Text>
          <Pressable onPress={handleSave} disabled={!canSave} hitSlop={10} style={{ padding: 4 }}>
            {saving ? (
              <ActivityIndicator color={c.primary} />
            ) : (
              <Text
                style={{
                  color: canSave ? c.primary : c.mutedForeground,
                  fontWeight: '700',
                  fontSize: 15,
                }}
              >
                {t('common.save', 'Зберегти')}
              </Text>
            )}
          </Pressable>
        </View>
        <View style={{ padding: Spacing.md, gap: Spacing.xs }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: c.mutedForeground }}>
            {t('trucks.plate', 'Номер')}
          </Text>
          <TextInput
            value={plate}
            onChangeText={(v) => setPlate(v.toUpperCase())}
            placeholder={t('trucks.platePlaceholder', 'Напр. BE 9130')}
            placeholderTextColor={c.mutedForeground}
            autoCapitalize="characters"
            autoFocus
            onSubmitEditing={handleSave}
            returnKeyType="done"
            style={[
              styles.input,
              { backgroundColor: c.card, borderColor: c.border, color: c.foreground },
            ]}
          />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bulkBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.xs },
  bulkActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  bulkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 9 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  mHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  mTitle: { fontSize: 16, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: 15 },
  list: { padding: Spacing.md, gap: Spacing.sm },
  chipsScroll: { flexGrow: 0 },
  chips: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.xs },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, paddingHorizontal: Spacing.md, paddingVertical: 6, maxWidth: 220 },
  searchWrap: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.sm, paddingVertical: 8 },
  searchInput: { flex: 1, fontSize: 15, padding: 0 },
});
