import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { Density } from '@/lib/calendar-layout';

export type PlannerView = 'board' | 'calendar' | 'map';

/** How this phone last showed the planner (the web keeps the same per browser). */
type PlannerPrefsState = {
  view: PlannerView;
  density: Density;
  /** The map's truck: "" = a route without a truck, null = never chosen. */
  mapTruck: string | null;
  mapTrip: string | null;
  setView: (view: PlannerView) => void;
  setDensity: (density: Density) => void;
  setMapTruck: (id: string) => void;
  setMapTrip: (id: string) => void;
};

export const usePlannerPrefs = create<PlannerPrefsState>()(
  persist(
    (set) => ({
      view: 'board',
      density: 'full',
      mapTruck: null,
      mapTrip: null,
      setView: (view) => set({ view }),
      setDensity: (density) => set({ density }),
      setMapTruck: (mapTruck) => set({ mapTruck }),
      setMapTrip: (mapTrip) => set({ mapTrip }),
    }),
    { name: 'planner-prefs', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
