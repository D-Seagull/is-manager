import { Image, type ImageSourcePropType, type ImageStyle, type StyleProp } from 'react-native';

import { useColorScheme } from '@/hooks/use-color-scheme';
import { useLogoTheme, type LogoTheme } from '@/hooks/use-app-settings';

/**
 * The IS Fleet wordmark, in the logo theme the ADMIN picked ("App settings").
 * The Christmas art is 900:197 (≈4.57:1) vs the standard 1994:324 (≈6.15:1) —
 * the hat adds height — so it gets a 1.35× taller box to come out as wide as
 * the standard one (same as the web and is-driver).
 */
export const LOGOS: Record<
  LogoTheme,
  { onLight: ImageSourcePropType; onDark: ImageSourcePropType; aspectRatio: number; scale: number }
> = {
  standard: {
    onLight: require('../assets/images/IS_logo.png'),
    onDark: require('../assets/images/is_logo__white.png'),
    aspectRatio: 1994 / 324,
    scale: 1,
  },
  christmas: {
    onLight: require('../assets/images/ny/logo-ny.webp'),
    onDark: require('../assets/images/ny/logo-ny-on-dark.webp'),
    aspectRatio: 900 / 197,
    scale: 1.35,
  },
};

/** `height` = the height of the STANDARD logo; the Christmas one scales up. */
export function BrandLogo({
  height,
  style,
}: {
  height: number;
  style?: StyleProp<ImageStyle>;
}) {
  const scheme = useColorScheme() ?? 'light';
  const theme = useLogoTheme();
  const logo = LOGOS[theme ?? 'standard'];

  return (
    <Image
      source={scheme === 'dark' ? logo.onDark : logo.onLight}
      style={[
        { height: height * logo.scale, aspectRatio: logo.aspectRatio },
        style,
        // Until the setting is known keep the space, show nothing, so the
        // Christmas logo doesn't flash the standard one first.
        theme === null && { opacity: 0 },
      ]}
      resizeMode="contain"
      accessibilityLabel="IS Fleet"
    />
  );
}
