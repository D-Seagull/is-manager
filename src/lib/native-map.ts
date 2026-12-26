import { Platform, TurboModuleRegistry } from 'react-native';

/**
 * The map's native part came with version 1.1.0. Older builds and Expo Go
 * don't have it, and importing the library there throws: check this first.
 */
export const hasNativeMap = Platform.OS !== 'web' && TurboModuleRegistry.get('MLRNMapViewModule') !== null;
