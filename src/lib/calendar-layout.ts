import type { CalendarBar, CalendarCell } from '@/lib/planner-calendar';

/** How much of each trip is shown: everything, a titled bar, or a bar with icons. */
export type Density = 'full' | 'compact' | 'overview';
export const DENSITIES: Density[] = ['full', 'compact', 'overview'];

/**
 * Per size: the fixed truck column, about how wide a day is, the height of a
 * lane of trips, and the least days the "to the end of the queue" period has.
 */
export const LAYOUT: Record<Density, { truckCol: number; day: number; lane: number; bar: number; minDays: number }> = {
  full: { truckCol: 104, day: 92, lane: 42, bar: 38, minDays: 7 },
  compact: { truckCol: 104, day: 56, lane: 40, bar: 32, minDays: 14 },
  overview: { truckCol: 102, day: 28, lane: 34, bar: 26, minDays: 28 },
};

/** Text lines of a day cell: a stop is one line, two with its hours. */
export const LINE = 17;
const CELL_PAD = 10;
const MIN_CELL = 64;

/** A whole number of days fits the screen, each about as wide as the size asks. */
export function dayWidth(density: Density, screen: number): number {
  const { truckCol, day } = LAYOUT[density];
  const room = Math.max(screen - truckCol, day);
  return room / Math.max(1, Math.round(room / day));
}

/** Lines in a cell; must match what the cell draws. `canPlan` adds "+ план". */
export function cellLines(cell: CalendarCell, canPlan: boolean): number {
  const { next, chips } = cell;
  const stops = next
    ? Math.max(chips.filter((x) => x.tripId === next.trip.id).length, chips.filter((x) => x.tripId !== next.trip.id).length)
    : chips.reduce((n, x) => n + (x.time ? 2 : 1), 0);
  return stops + (cell.transit ? 1 : 0) + (cell.plan || (cell.bar && canPlan) ? 1 : 0) + (cell.memo ? 1 : 0);
}

/** A truck's row is as high as its fullest day. */
export function cellsHeight(cells: CalendarCell[], canPlan: boolean): number {
  const lines = cells.reduce((n, x) => Math.max(n, cellLines(x, canPlan)), 0);
  return Math.max(MIN_CELL, lines * LINE + CELL_PAD);
}

/**
 * Which of `n` equal steps to draw for the visible part [from, to]: a few more
 * on both sides, moving in blocks so that not every scrolled pixel redraws.
 */
export function windowOf(from: number, to: number, n: number, block: number): [number, number] {
  return [
    Math.max(0, (Math.floor(from / block) - 1) * block),
    Math.min(n - 1, (Math.floor(to / block) + 2) * block - 1),
  ];
}

export interface Segment {
  bar: CalendarBar;
  /** In days from the first shown one, halves on a shared day. */
  x0: number;
  x1: number;
}

/** Whose days the cells are: the frame of each trip under its header. */
export function bodySegments(cells: CalendarCell[]): Segment[] {
  const out: Segment[] = [];
  const add = (bar: CalendarBar, x0: number, x1: number) => {
    const last = out[out.length - 1];
    if (last?.bar === bar && last.x1 === x0) last.x1 = x1;
    else out.push({ bar, x0, x1 });
  };
  cells.forEach(({ bar, next }, i) => {
    if (!bar) return;
    add(bar, i, next ? i + 0.5 : i + 1);
    if (next) add(next, i + 0.5, i + 1);
  });
  return out;
}

/** Every other day is a shade darker, by the date: it stays when weeks are added. */
export const isShaded = (date: string) => Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000) % 2 === 0;
export const isWeekend = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay() % 6 === 0;

/** "12–14 січ", "30 січ – 2 лют"; `month` = the short name, numbers where a language has none. */
export function rangeLabel(first: string, last: string, month: (date: string) => string): string {
  const [a, b] = [month(first), month(last)];
  if (/\d/.test(a)) {
    const num = (d: string) => `${d.slice(8)}.${d.slice(5, 7)}`;
    return `${num(first)}–${num(last)}`;
  }
  const [x, y] = [Number(first.slice(8)), Number(last.slice(8))];
  return first.slice(0, 7) === last.slice(0, 7) ? `${x}–${y} ${b}` : `${x} ${a} – ${y} ${b}`;
}
