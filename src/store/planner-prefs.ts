import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { Density } from '@/lib/calendar-layout';

export type PlannerView = 'board' | 'calendar';

/** How this phone last showed the planner (the web keeps the same per browser). */
type PlannerPrefsState = {
  view: PlannerView;
  density: Density;
  setView: (view: PlannerView) => void;
  setDensity: (density: Density) => void;
};

export const usePlannerPrefs = create<PlannerPrefsState>()(
  persist(
    (set) => ({
      view: 'board',
      density: 'full',
      setView: (view) => set({ view }),
      setDensity: (density) => set({ density }),
    }),
    { name: 'planner-prefs', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
