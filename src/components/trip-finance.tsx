import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { green, red } from '@/components/planner/tones';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useSaveTripFinance, useTripFinance, useTripOrder } from '@/hooks/use-order-import';
import { openRemoteFile } from '@/lib/open-file';
import {
  emptyFinance,
  financePayload,
  financeSummaryParts,
  financeToForm,
  margin,
  serverMessage,
  type FinanceFormData,
} from '@/lib/order-import';

type C = (typeof Colors)['light'];

/**
 * Money and distance of a trip, with the "managers only" mark: carrier rate
 * and the client's price, the margin between them, kilometres and tolls.
 * Units sit inside the boxes; one currency for every amount.
 */
export function FinanceFields({
  c,
  value,
  onChange,
}: {
  c: C;
  value: FinanceFormData;
  onChange: (v: FinanceFormData) => void;
}) {
  const { t, i18n } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const set = (key: keyof FinanceFormData) => (v: string) => onChange({ ...value, [key]: v });
  const currency = value.currency.trim().toUpperCase();
  const box = [styles.box, { backgroundColor: c.card, borderColor: c.border }];
  const field = (key: keyof FinanceFormData, unit: string, kb: 'decimal-pad' | 'number-pad') => {
    const label = t(`orderImport.finance.${key}`);
    return (
      <View style={styles.cell}>
        <Text style={[styles.small, { color: c.mutedForeground }]} numberOfLines={1}>{label}</Text>
        <View style={box}>
          <TextInput
            value={value[key]}
            onChangeText={set(key)}
            keyboardType={kb}
            accessibilityLabel={`${label}, ${unit}`}
            style={[styles.boxInput, { color: c.foreground }]}
          />
          <Text style={[styles.small, { color: c.mutedForeground }]}>{unit}</Text>
        </View>
      </View>
    );
  };
  const gain = margin(financePayload(value));
  const tone = gain === null ? null : gain < 0 ? red(scheme) : green(scheme);
  return (
    <View style={{ gap: Spacing.sm }}>
      <View style={styles.row}>
        <Ionicons name="lock-closed-outline" size={13} color={c.mutedForeground} />
        <Text style={[styles.label, { color: c.foreground }]}>{t('orderImport.finance.title', 'Фінанси')}</Text>
        <Text style={[styles.small, { color: c.mutedForeground, flex: 1 }]} numberOfLines={1}>
          {t('orderImport.finance.managersOnly', 'бачать лише менеджери')}
        </Text>
        <TextInput
          value={value.currency}
          onChangeText={(v) => set('currency')(v.toUpperCase())}
          autoCapitalize="characters"
          maxLength={3}
          accessibilityLabel={t('orderImport.finance.currency', 'Валюта')}
          style={[styles.input, styles.currency, { backgroundColor: c.card, borderColor: c.border, color: c.foreground }]}
        />
      </View>
      <View style={styles.row}>
        {field('freightRate', currency, 'decimal-pad')}
        {field('salePrice', currency, 'decimal-pad')}
      </View>
      <View style={styles.row}>
        <View style={styles.cell}>
          <Text style={[styles.small, { color: c.mutedForeground }]} numberOfLines={1}>{t('orderImport.finance.margin')}</Text>
          <View
            accessible
            accessibilityHint={gain === null ? t('orderImport.finance.salePriceHint') : undefined}
            style={[styles.box, { borderColor: tone ? tone.bg : c.border, backgroundColor: tone ? tone.bg : c.muted }]}
          >
            <Text style={[styles.boxValue, { color: tone ? tone.fg : c.mutedForeground }]} numberOfLines={1}>
              {gain === null ? '—' : gain.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
            {gain === null ? null : <Text style={[styles.small, { color: tone?.fg }]}>{currency}</Text>}
          </View>
        </View>
        {field('loadedKm', t('orderImport.finance.km'), 'number-pad')}
      </View>
      <View style={styles.row}>
        {field('emptyKm', t('orderImport.finance.km'), 'number-pad')}
        {field('tolls', currency, 'decimal-pad')}
      </View>
    </View>
  );
}

/**
 * The trip header's managers-only line: the order file (if any) and the
 * money — "1 451,30 EUR · 1264 km + 240 km empty · tolls 368,42" — with edit.
 */
export function TripFinanceLine({ c, tripId }: { c: C; tripId: string }) {
  const { t, i18n } = useTranslation();
  const { data: finance, isLoading } = useTripFinance(tripId);
  const { data: order } = useTripOrder(tripId);
  const save = useSaveTripFinance(tripId);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<FinanceFormData>(emptyFinance());

  if (isLoading) return null;

  const p = finance ? financeSummaryParts(finance, i18n.language) : null;
  const parts: string[] = [];
  if (p?.rate) parts.push(p.rate);
  const km = [
    p?.loadedKm != null ? t('orderImport.finance.kmLoaded', '{{km}} км', { km: p.loadedKm }) : null,
    p?.emptyKm != null ? t('orderImport.finance.kmEmpty', '{{km}} км порожнього пробігу', { km: p.emptyKm }) : null,
  ].filter(Boolean);
  if (km.length) parts.push(km.join(' + '));
  if (p?.tolls) parts.push(t('orderImport.finance.tollsValue', 'дороги {{value}}', { value: p.tolls }));
  if (p?.sale) parts.push(t('orderImport.finance.saleValue', { value: p.sale }));
  if (p?.margin) parts.push(t('orderImport.finance.marginValue', { value: p.margin }));
  const line = parts.join(' · ');

  const openOrder = async () => {
    if (!order?.url) return;
    try {
      await openRemoteFile({ id: order.id, signedUrl: order.url, fileName: order.fileName });
    } catch (e) {
      Alert.alert(t('common.error', 'Помилка'), serverMessage(e) ?? undefined);
    }
  };

  return (
    <View style={[styles.line, { borderTopColor: c.border }]}>
      <Ionicons name="lock-closed-outline" size={13} color={c.mutedForeground} />
      <Text style={{ flex: 1, fontSize: 12, color: c.mutedForeground }}>
        {line || t('orderImport.finance.none', 'Фінанси не вказані')}
      </Text>
      {order?.url ? (
        <Pressable onPress={() => void openOrder()} hitSlop={8} style={styles.iconBtn}>
          <Ionicons name="document-text-outline" size={17} color={c.primary} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => {
          setForm(financeToForm(finance));
          setEditing(true);
        }}
        hitSlop={8}
        style={styles.iconBtn}
      >
        <Ionicons name={line ? 'pencil' : 'add'} size={16} color={c.mutedForeground} />
      </Pressable>

      <Modal visible={editing} transparent animationType="fade" onRequestClose={() => setEditing(false)}>
        <Pressable style={styles.backdrop} onPress={() => setEditing(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: c.card }]} onPress={(e) => e.stopPropagation()}>
            <FinanceFields c={c} value={form} onChange={setForm} />
            <View style={[styles.row, { justifyContent: 'flex-end' }]}>
              <Pressable onPress={() => setEditing(false)} hitSlop={6} style={styles.textBtn}>
                <Text style={{ color: c.mutedForeground, fontWeight: '600' }}>{t('common.cancel', 'Скасувати')}</Text>
              </Pressable>
              <Pressable
                disabled={save.isPending}
                onPress={async () => {
                  try {
                    await save.mutateAsync(financePayload(form));
                    setEditing(false);
                  } catch (e) {
                    Alert.alert(t('orderImport.finance.saveFailed', 'Не вдалося зберегти фінанси'), serverMessage(e) ?? undefined);
                  }
                }}
                style={styles.textBtn}
              >
                {save.isPending ? (
                  <ActivityIndicator color={c.primary} />
                ) : (
                  <Text style={{ color: c.primary, fontWeight: '700' }}>{t('common.save', 'Зберегти')}</Text>
                )}
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  label: { fontSize: 13, fontWeight: '600' },
  small: { fontSize: 11 },
  input: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 7, fontSize: 14 },
  cell: { flex: 1, minWidth: 0, gap: 4 },
  box: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 42, borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: 10 },
  boxInput: { flex: 1, minWidth: 0, fontSize: 15, paddingVertical: 8 },
  boxValue: { flex: 1, fontSize: 15, fontWeight: '700' },
  currency: { width: 58, textAlign: 'center', fontWeight: '700' },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, borderTopWidth: StyleSheet.hairlineWidth },
  iconBtn: { padding: 4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: Spacing.md },
  sheet: { borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.md },
  textBtn: { paddingHorizontal: Spacing.sm, paddingVertical: 6, minWidth: 64, alignItems: 'center' },
});
