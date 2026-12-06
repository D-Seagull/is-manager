import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CallSheet } from '@/components/call-sheet';
import { ChatAvatar } from '@/components/chat-avatar';
import { StatusDot } from '@/components/status-dot';
import { Colors, Radius, Spacing, type ThemeColors } from '@/constants/theme';
import { bottomBarPadding } from '@/lib/insets';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useUserDetail } from '@/hooks/use-people';
import { fullName } from '@/lib/format';

const LANG_LABELS: Record<string, string> = {
  EN: 'English',
  UK: 'Українська',
  PL: 'Polski',
  LT: 'Lietuvių',
  DE: 'Deutsch',
  RU: 'Русский',
};

/**
 * A read-only mini profile — opened by tapping a sender's name/avatar in chat.
 * Shows who someone is (name, role, contacts, language, team lead) without the
 * full-screen profile's actions. Available to every user.
 */
export function UserCardSheet({
  userId,
  onClose,
}: {
  userId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const { data: person, isLoading } = useUserDetail(userId);
  const [callOpen, setCallOpen] = useState(false);

  return (
    <Modal
      transparent
      visible={!!userId}
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: c.card,
              borderColor: c.border,
              paddingBottom: bottomBarPadding(insets, Spacing.md) + Spacing.md,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.grabber, { backgroundColor: c.border }]} />

          {isLoading || !person ? (
            <View style={styles.center}>
              <ActivityIndicator color={c.primary} />
            </View>
          ) : (
            <>
              <View style={styles.profile}>
                <View>
                  <ChatAvatar user={person} size={56} />
                  <View style={styles.dotWrap}>
                    <StatusDot user={person} size={13} ring={c.card} />
                  </View>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.name, { color: c.foreground }]} numberOfLines={1}>
                    {fullName(person) || '—'}
                  </Text>
                  <Text style={[styles.role, { color: c.mutedForeground }]}>
                    {person.role}
                  </Text>
                </View>
              </View>

              <View style={styles.info}>
                {person.phone ? (
                  <Row
                    icon="call-outline"
                    label={t('login.phone', 'Телефон')}
                    value={person.phone}
                    c={c}
                    onPress={() => setCallOpen(true)}
                  />
                ) : null}
                {person.email ? (
                  <Row
                    icon="mail-outline"
                    label={t('login.email', 'Email')}
                    value={person.email}
                    c={c}
                    onPress={() => void Linking.openURL(`mailto:${person.email}`).catch(() => {})}
                  />
                ) : null}
                {person.language ? (
                  <Row
                    icon="language-outline"
                    label={t('settings.language.title', 'Мова')}
                    value={LANG_LABELS[person.language] ?? person.language}
                    c={c}
                  />
                ) : null}
                {person.currentTruck ? (
                  <Row
                    iconNode={<MaterialCommunityIcons name="truck-outline" size={16} color={c.mutedForeground} />}
                    label={t('nav.items.trucks', 'Вантажівка')}
                    value={person.currentTruck.plate}
                    c={c}
                  />
                ) : null}
                {person.teamlead ? (
                  <Row
                    icon="ribbon-outline"
                    label={t('people.teamlead', 'Тімлід')}
                    value={fullName(person.teamlead) || '—'}
                    c={c}
                  />
                ) : null}
              </View>
              {person.phone ? (
                <CallSheet
                  visible={callOpen}
                  phone={person.phone}
                  name={fullName(person)}
                  onClose={() => setCallOpen(false)}
                />
              ) : null}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Row({
  icon,
  iconNode,
  label,
  value,
  c,
  onPress,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  iconNode?: ReactNode;
  label: string;
  value: string;
  c: ThemeColors;
  /** Makes the row tappable (call, write an email) and tints the value. */
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}
    >
      {iconNode ?? <Ionicons name={icon ?? 'ellipse-outline'} size={16} color={c.mutedForeground} />}
      <Text style={{ color: c.mutedForeground, fontSize: 13, width: 84 }}>{label}</Text>
      <Text
        style={{ flex: 1, color: onPress ? c.primary : c.foreground, fontSize: 14 }}
        numberOfLines={1}
      >
        {value}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.md,
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: Spacing.sm },
  center: { paddingVertical: Spacing.xl, alignItems: 'center', justifyContent: 'center' },
  profile: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  dotWrap: { position: 'absolute', right: -2, bottom: -2 },
  name: { fontSize: 18, fontWeight: '700' },
  role: { fontSize: 13, marginTop: 2, textTransform: 'capitalize' },
  info: { gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 8 },
});
