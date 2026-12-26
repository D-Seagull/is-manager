import { useTranslation } from 'react-i18next';

import { formatDate } from '@/lib/format-date';
import { relativeDay } from '@/lib/planner';

/** "YYYY-MM-DD" → "пт, 20.12" in the app's language. */
export const shortDay = (date: string) =>
  formatDate(`${date}T12:00:00`, { weekday: 'short', day: '2-digit', month: '2-digit' });

/** "сьогодні 08:00–10:00", "пт, 20.12 08:00" … relative to the board's clock. */
export function usePlannerWhen(now: string) {
  const { t } = useTranslation();
  return (date: string | null, time = '') => {
    if (!date) return time;
    const rel = relativeDay(date, now);
    const day = rel ? t(`planner.day.${rel}`) : shortDay(date);
    return time ? `${day} ${time}` : day;
  };
}
