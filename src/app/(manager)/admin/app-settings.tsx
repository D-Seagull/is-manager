import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { LOGOS } from '@/components/brand-logo';
import { InsetScrollView } from '@/components/inset-list';
import { SectionHeader } from '@/components/section-header';
import { Colors, Radius, Spacing } from '@/constants/theme';
import {
  useAppSettings,
  useUpdateAppSettings,
  type LogoTheme,
} from '@/hooks/use-app-settings';
import { useColorScheme } from '@/hooks/use-color-scheme';

const OPTIONS: LogoTheme[] = ['standard', 'christmas'];

/**
 * ADMIN — platform-wide settings (every company, every user). Mirrors the
 * web's /admin/app-settings: the logo theme (standard / Christmas) that the
 * web, the desktop, is-driver and this app show.
 */
export default function AdminAppSettingsScreen() {
  const c = Colors[useColorScheme() ?? 'light'];
  const { t } = useTranslation();
  const { data, isLoading } = useAppSettings();
  const update = useUpdateAppSettings();
  const current: LogoTheme = data?.logoTheme ?? 'standard';

  const pick = (value: LogoTheme) => {
    if (value === current || update.isPending) return;
    update.mutate(
      { logoTheme: value },
      {
        onError: () =>
          Alert.alert(t('admin.appSettings.saveFailed', 'Не вдалося зберегти')),
      },
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <SectionHeader title={t('admin.appSettings.title', 'Налаштування застосунку')} />

      <InsetScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.subtitle, { color: c.mutedForeground }]}>
          {t('admin.appSettings.subtitle', 'Діють для всіх компаній і всіх користувачів.')}
        </Text>

        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.cardTitle, { color: c.foreground }]}>
            {t('admin.appSettings.logo.title', 'Логотип')}
          </Text>
          <Text style={[styles.hint, { color: c.mutedForeground }]}>
            {t(
              'admin.appSettings.logo.hint',
              'Який логотип бачать усі: у вебі, на десктопі та в мобільних застосунках.',
            )}
          </Text>

          {isLoading ? (
            <View style={styles.center}>
              <ActivityIndicator color={c.primary} />
            </View>
          ) : (
            <View accessibilityRole="radiogroup" style={styles.options}>
              {OPTIONS.map((value) => {
                const logo = LOGOS[value];
                const selected = value === current;
                const saving = update.isPending && update.variables?.logoTheme === value;
                return (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, disabled: update.isPending }}
                    disabled={update.isPending}
                    onPress={() => pick(value)}
                    style={({ pressed }) => [
                      styles.option,
                      {
                        borderColor: selected ? c.primary : c.border,
                        borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
                        opacity: pressed ? 0.85 : 1,
                      },
                    ]}
                  >
                    <View style={[styles.preview, { backgroundColor: '#FFFFFF' }]}>
                      <Image
                        source={logo.onLight}
                        style={{ height: 24 * logo.scale, aspectRatio: logo.aspectRatio }}
                        resizeMode="contain"
                      />
                    </View>
                    <View style={[styles.preview, { backgroundColor: '#0F172A' }]}>
                      <Image
                        source={logo.onDark}
                        style={{ height: 24 * logo.scale, aspectRatio: logo.aspectRatio }}
                        resizeMode="contain"
                      />
                    </View>
                    <View style={styles.optionLabel}>
                      <Ionicons
                        name={selected ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={selected ? c.primary : c.mutedForeground}
                      />
                      <Text style={[styles.optionText, { color: c.foreground }]}>
                        {value === 'christmas'
                          ? t('admin.appSettings.logo.christmas', 'Новорічний')
                          : t('admin.appSettings.logo.standard', 'Стандартний')}
                      </Text>
                      {saving && <ActivityIndicator size="small" color={c.mutedForeground} />}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </InsetScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { padding: Spacing.md, gap: Spacing.md },
  subtitle: { fontSize: 13 },
  center: { paddingVertical: Spacing.xl, alignItems: 'center' },
  card: {
    borderRadius: Radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: Spacing.md,
  },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 13, marginTop: 2, marginBottom: Spacing.md },
  options: { gap: Spacing.sm },
  option: {
    borderRadius: Radius.lg,
    padding: Spacing.sm,
    gap: Spacing.sm,
  },
  preview: {
    height: 64,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
  },
  optionLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  optionText: { fontSize: 14, fontWeight: '600' },
});
