import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { Sheet } from '@/components/planner/sheet';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

const pad = (n: number) => String(n).padStart(2, '0');
const toTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The system picker for a day or a time: Android's own dialog, a wheel in a
 * sheet on iPhone (there the picker is a view, not a dialog).
 */
export function WhenPicker({
  mode,
  value,
  title,
  onPick,
  onClose,
}: {
  mode: 'date' | 'time';
  /** "HH:mm" or "YYYY-MM-DD"; what it opens on. */
  value: string;
  title: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const scheme = useColorScheme() ?? 'light';
  const c = Colors[scheme];
  const [date, setDate] = useState(() => {
    const d = new Date(mode === 'date' ? `${value}T12:00:00` : `${toDay(new Date())}T${value}:00`);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  });
  const text = (d: Date) => (mode === 'date' ? toDay(d) : toTime(d));

  if (Platform.OS !== 'ios') {
    return (
      <DateTimePicker
        value={date}
        mode={mode}
        is24Hour
        onChange={(e, d) => {
          onClose();
          if (e.type === 'set' && d) onPick(text(d));
        }}
      />
    );
  }
  return (
    <Sheet open onClose={onClose} title={title}>
      <DateTimePicker
        value={date}
        mode={mode}
        display={mode === 'date' ? 'inline' : 'spinner'}
        themeVariant={scheme}
        onChange={(_e, d) => d && setDate(d)}
      />
      <Pressable
        onPress={() => {
          onPick(text(date));
          onClose();
        }}
        accessibilityRole="button"
        style={[styles.done, { backgroundColor: c.primary }]}
      >
        <Text style={[styles.doneText, { color: c.primaryForeground }]}>{t('planner.phone.done')}</Text>
      </Pressable>
    </Sheet>
  );
}

/** "HH:mm" in a box; empty until picked, the cross empties it again. */
export function TimeField({
  value,
  opensOn,
  label,
  disabled,
  onChange,
  onClear,
}: {
  value: string;
  /** Where the picker starts while there is no value. */
  opensOn: string;
  label: string;
  disabled?: boolean;
  onChange: (time: string) => void;
  onClear?: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.card, opacity: disabled ? 0.5 : 1 }]}>
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || '—'}`}
        accessibilityState={{ disabled }}
        style={styles.value}
      >
        <Text style={[styles.valueText, { color: value ? c.foreground : c.mutedForeground }]}>{value || '--:--'}</Text>
      </Pressable>
      {value && onClear ? (
        <Pressable
          onPress={onClear}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${t('planner.phone.clear')}`}
        >
          <Ionicons name="close-circle" size={18} color={c.mutedForeground} />
        </Pressable>
      ) : (
        <Ionicons name="time-outline" size={17} color={c.mutedForeground} />
      )}
      {open ? (
        <WhenPicker mode="time" value={value || opensOn} title={label} onPick={onChange} onClose={() => setOpen(false)} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderWidth: 1, borderRadius: Radius.md, paddingRight: Spacing.md },
  value: { flex: 1, minHeight: 44, justifyContent: 'center', paddingLeft: Spacing.md },
  valueText: { fontSize: 16, fontVariant: ['tabular-nums'] },
  done: { minHeight: 46, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  doneText: { fontSize: 15, fontWeight: '700' },
});
