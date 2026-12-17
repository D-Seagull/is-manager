import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { BroadcastModal } from '@/components/broadcast-modal';
import { ScreenPlaceholder } from '@/components/screen-placeholder';
import { SectionHeader } from '@/components/section-header';
import { TruckCard } from '@/components/truck-card';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { InsetFlatList } from '@/components/inset-list';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useMyTrucks } from '@/hooks/use-my-trucks';
import { matchesMyTruck, sortMyTrucks } from '@/lib/my-trucks-order';

export default function MyTrucksScreen() {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const { data: trucks, isLoading, refetch } = useMyTrucks();
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [search, setSearch] = useState('');


  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused) void refetch();
  }, [isFocused, refetch]);

  // Like a messenger: the truck with the newest chat message on top, the
  // ones without messages below by plate. Unread only highlights a card.
  const sortedTrucks = sortMyTrucks(
    (trucks ?? []).filter((tr) => matchesMyTruck(tr, search)),
  );

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      <SectionHeader
        title={t('nav.items.myTrucks', 'Мої вантажівки')}
        right={
          <Pressable
            onPress={() => setBroadcastOpen(true)}
            hitSlop={10}
            style={{ padding: 4 }}
            accessibilityLabel={t('broadcast.title', 'Розсилка')}
          >
            <Ionicons name="megaphone-outline" size={22} color={c.primary} />
          </Pressable>
        }
      />

      {!!trucks?.length && (
        <View style={styles.searchWrap}>
          <View style={[styles.searchBox, { backgroundColor: c.muted }]}>
            <Ionicons name="search" size={15} color={c.mutedForeground} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('myTrucks.searchPlaceholder', 'Пошук за номером, водієм, телефоном, № замовлення…')}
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
      )}

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={c.primary} />
        </View>
      ) : !trucks || trucks.length === 0 ? (
        <ScreenPlaceholder
          icon="bus-outline"
          title={t('myTrucks.empty.title', 'Немає вантажівок')}
          subtitle={t('myTrucks.empty.subtitle', 'За вами ще не закріплено жодної машини.')}
        />
      ) : sortedTrucks.length === 0 ? (
        <View style={styles.center}>
          <Text style={{ color: c.mutedForeground }}>{t('common.noMatches', 'Нічого не знайдено')}</Text>
        </View>
      ) : (
        <InsetFlatList
          data={sortedTrucks}
          keyExtractor={(tr) => tr.id}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => <TruckCard truck={item} showCall />}
        />
      )}

      <BroadcastModal visible={broadcastOpen} onClose={() => setBroadcastOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { padding: Spacing.md, paddingTop: Spacing.xs, gap: Spacing.sm },
  searchWrap: { paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.md, paddingHorizontal: Spacing.sm, paddingVertical: 8 },
  searchInput: { flex: 1, fontSize: 15, padding: 0 },
});
