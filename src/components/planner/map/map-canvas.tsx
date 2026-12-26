import type { ComponentType } from 'react';

import type { ParkingMapProps } from '@/components/planner/map/types';
import { hasNativeMap } from '@/lib/native-map';

/**
 * The map, or null in a build without its native part. `require` and not
 * `import`: the library throws while it loads there, and would take the whole
 * planner with it.
 */
export const MapCanvas: ComponentType<ParkingMapProps> | null = hasNativeMap
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only where it can work
    (require('./parking-map') as typeof import('./parking-map')).ParkingMap
  : null;
