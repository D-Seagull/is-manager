/**
 * How long a trip takes with the breaks one driver has to make (EU 561/2006):
 * 45 minutes after 4.5 hours at the wheel, 11 hours of rest after 9. A hint for
 * the dispatcher, not a tachograph: no 10-hour days, 9-hour rests or weekends.
 */
export const NONSTOP_MIN = 270;
export const DAY_MIN = 540;
export const BREAK_MIN = 45;
export const REST_MIN = 660;

export interface DrivePlan {
  /** Minutes from the start to the arrival. */
  total: number;
  breaks: number;
  rests: number;
}

/** `driven` = minutes already at the wheel today. */
export function planDrive(minutes: number, driven = 0): DrivePlan {
  let left = Math.max(0, minutes);
  let day = Math.min(DAY_MIN, Math.max(0, driven));
  let nonstop = day % NONSTOP_MIN;
  const plan: DrivePlan = { total: left, breaks: 0, rests: 0 };
  while (left > 0) {
    if (day >= DAY_MIN) {
      plan.rests++;
      day = nonstop = 0;
    } else if (nonstop >= NONSTOP_MIN) {
      plan.breaks++;
      nonstop = 0;
    }
    const step = Math.min(left, NONSTOP_MIN - nonstop, DAY_MIN - day);
    left -= step;
    day += step;
    nonstop += step;
  }
  plan.total += plan.breaks * BREAK_MIN + plan.rests * REST_MIN;
  return plan;
}

/** The road to a point; `sum` = driving from the start. */
export type Leg = { km: number; minutes: number; sum: number };

/** The road to each point of the list; null = the first one, or not on the map. */
export function legsOfRows(onMap: boolean[], legs: { km: number; minutes: number }[] = []): (Leg | null)[] {
  let next = -1;
  let sum = 0;
  return onMap.map((on) => {
    if (!on) return null;
    const leg = legs[next++];
    if (!leg) return null;
    sum += leg.minutes;
    return { ...leg, sum };
  });
}
