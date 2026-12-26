import type { TripStage, TripStatus } from '@/constants/trip-status';
import type { StopType } from '@/lib/types';

/**
 * The dispatcher board (GET /planner/board). The column is decided by the
 * server from the truck's current trip; the client only groups and filters.
 */
/** The column a truck's current trip status puts it in (the server's `column`). */
export type StatusColumn = 'FREE' | 'LOADING' | 'UNLOADING';
/**
 * Board columns. SCHEDULED ('Запланована') is not a trip status: the truck
 * has its instructions and needs no attention — it lands there when its day
 * plan goes out, or by hand. REPAIR isn't one either: trucks under repair
 * with no trip; one with an open trip stays with the trip, marked red.
 */
export type BoardColumn = StatusColumn | 'SCHEDULED' | 'REPAIR';

/** Left to right: free, loading side (incl. trips not started yet), unloading, planned, repair. */
export const BOARD_COLUMNS: BoardColumn[] = ['FREE', 'LOADING', 'UNLOADING', 'SCHEDULED', 'REPAIR'];

type Placed = Pick<BoardTruck, 'column' | 'scheduled' | 'repair'>;

/** The column a card is shown in (status column FREE = no open trip). */
export const displayColumn = (t: Placed): BoardColumn =>
  t.repair && t.column === 'FREE' ? 'REPAIR' : t.scheduled ? 'SCHEDULED' : t.column;

export type BoardScope = 'my' | 'all';

export interface BoardStop {
  id: string;
  type: StopType;
  order: number;
  name: string | null;
  address: string | null;
  coords: string | null;
  windowDate: string | null;
  windowStart: string | null;
  windowEnd: string | null;
}

export interface BoardMessage {
  content: string;
  kind: 'text' | 'file' | 'voice';
  senderId: string;
  senderName: string;
  mine: boolean;
  createdAt: string;
}

export interface BoardTruck {
  id: string;
  plate: string;
  /** Marked as under repair (independent of trips). */
  repair?: boolean;
  /** Column of the current trip's status (where it goes when not planned). */
  column: StatusColumn;
  /** In 'Запланована': its day plan went out, or a dispatcher put it there. */
  scheduled?: boolean;
  /** Placed by hand by me; counts only while the card is in that column. */
  pin?: { column: BoardColumn; position: number } | null;
  manager: { id: string; firstName: string; lastName: string | null } | null;
  driver: {
    id: string;
    firstName: string;
    lastName: string | null;
    avatar: string | null;
    status?: 'ONLINE' | 'BUSY' | 'AWAY' | 'SLEEP' | 'VACATION';
    statusUntil?: string | null;
    lastSeenAt?: string | null;
  } | null;
  trip: {
    id: string;
    title: string;
    status: TripStatus;
    orderNumber: string | null;
    /** The trip's manager — the only dispatcher who writes in its chat. */
    managerId?: string | null;
    /** The load went on in this run: ON_WAY / ON_SITE mean the unloading side. */
    loaded?: boolean;
    nextStop: BoardStop | null;
    late: boolean;
  } | null;
  /** Today's day plan already went to the driver. */
  planSent?: boolean;
  /** Open trips waiting behind the current one. */
  queued: number;
  /** Idle truck: where and when it finished its last trip. */
  lastDelivery: { address: string | null; at: string } | null;
  /** Newest message in a chat the caller takes part in; null = none. */
  lastMessage: BoardMessage | null;
}

export interface Board {
  /** Server wall clock, 'YYYY-MM-DD HH:mm' in the caller's time zone. */
  now: string;
  trucks: BoardTruck[];
}

/** A free truck standing this long (hours since its last delivery) is highlighted. */
const IDLE_HOURS = 2;

/**
 * Whole hours a truck has stood without a task since its last delivery, once
 * it's long enough to point out; null = it isn't (busy, in repair, no trip
 * yet). `now` = the board's wall clock.
 */
export function idleHours(
  truck: Pick<BoardTruck, 'trip' | 'repair' | 'lastDelivery'>,
  now: string,
): number | null {
  if (truck.trip || truck.repair || !truck.lastDelivery) return null;
  const ms = Date.parse(now.replace(' ', 'T')) - Date.parse(truck.lastDelivery.at);
  const hours = Math.floor(ms / 3_600_000);
  return hours >= IDLE_HOURS ? hours : null;
}

const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/\s+/g, '');

/** Search by plate, driver, trip title or order number (spaces ignored). */
export function matchesBoardTruck(truck: BoardTruck, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  return [
    truck.plate,
    truck.driver?.firstName,
    truck.driver?.lastName,
    truck.driver ? `${truck.driver.firstName}${truck.driver.lastName ?? ''}` : '',
    truck.trip?.title,
    truck.trip?.orderNumber,
  ].some((v) => norm(v).includes(q));
}

/**
 * Trucks per column, filtered by the search. Inside a column: the cards I
 * placed by hand, in my order; below them late ones first, then those with unread messages, then by plate.
 */
export function groupBoard(
  trucks: BoardTruck[],
  query: string,
  unread: (truck: BoardTruck) => number = () => 0,
): Record<BoardColumn, BoardTruck[]> {
  const out: Record<BoardColumn, BoardTruck[]> = {
    FREE: [],
    LOADING: [],
    UNLOADING: [],
    SCHEDULED: [],
    REPAIR: [],
  };
  for (const t of trucks) {
    if (matchesBoardTruck(t, query)) out[displayColumn(t)].push(t);
  }
  for (const col of BOARD_COLUMNS) {
    out[col].sort(
      (a, b) =>
        comparePins(a, b, col) ||
        Number(!!b.trip?.late) - Number(!!a.trip?.late) ||
        Number(unread(b) > 0) - Number(unread(a) > 0) ||
        a.plate.localeCompare(b.plate),
    );
  }
  return out;
}

const isPinned = (t: BoardTruck, col: BoardColumn) => t.pin?.column === col;

/** Cards placed by hand first, in their order; 0 = decide by the rest. */
function comparePins(a: BoardTruck, b: BoardTruck, col: BoardColumn): number {
  const [pa, pb] = [isPinned(a, col), isPinned(b, col)];
  if (pa && pb) return a.pin!.position - b.pin!.position;
  return Number(pb) - Number(pa);
}

/** Whether the column holds cards placed by hand. */
export const hasOwnOrder = (cards: BoardTruck[], col: BoardColumn) => cards.some((t) => isPinned(t, col));

/**
 * The hand-made order of a column after dropping card `id` before / after
 * card `ref`. `cards` = the whole column (no search filter), top first. The
 * result holds everything down to the lowest placed card: the ones above the
 * dropped card must keep their places too. The rest stays automatic.
 */
export function placeCard(
  cards: BoardTruck[],
  col: BoardColumn,
  id: string,
  ref: string,
  side: 'before' | 'after',
): string[] {
  const card = cards.find((t) => t.id === id);
  const next = cards.filter((t) => t.id !== id);
  const at = next.findIndex((t) => t.id === ref);
  if (!card || at < 0) return [];
  const index = side === 'before' ? at : at + 1;
  next.splice(index, 0, card);
  const last = next.reduce((acc, t, i) => (t.id !== id && isPinned(t, col) ? i : acc), index);
  return next.slice(0, Math.max(index, last) + 1).map((t) => t.id);
}

/**
 * 'YYYY-MM-DD' relative to the board's 'now': today / tomorrow / yesterday,
 * or null when it's further away (the caller prints the date itself).
 */
export function relativeDay(
  date: string,
  now: string,
): 'today' | 'tomorrow' | 'yesterday' | null {
  const today = now.slice(0, 10);
  const shift = (d: string, days: number) => {
    const x = new Date(`${d}T00:00:00Z`);
    x.setUTCDate(x.getUTCDate() + days);
    return x.toISOString().slice(0, 10);
  };
  if (date === today) return 'today';
  if (date === shift(today, 1)) return 'tomorrow';
  if (date === shift(today, -1)) return 'yesterday';
  return null;
}

/** Same rule as the server's boardColumn (planner-board.ts), for optimistic moves. */
export function columnForStatus(status: TripStatus | null | undefined, loaded = false): StatusColumn {
  if (status === 'ON_WAY' || status === 'ON_SITE') return loaded ? 'UNLOADING' : 'LOADING';
  if (status === 'LOADED') return 'UNLOADING';
  if (status === 'ASSIGNED' || status === 'ACCEPTED') return 'LOADING';
  return 'FREE';
}

/** Whether the load is on after a status change (back to queued = starts over). */
export function loadedAfter(status: TripStatus, before = false): boolean {
  if (status === 'LOADED') return true;
  if (status === 'ASSIGNED' || status === 'ACCEPTED') return false;
  return before;
}

/** What dropping a card on another column does. */
export type BoardMove =
  | { kind: 'status'; status: TripStatus; backward: boolean; unschedule?: boolean }
  | { kind: 'newTask'; unschedule?: boolean }
  | { kind: 'schedule' }
  | { kind: 'unschedule' }
  | { kind: 'repair' }
  | { kind: 'repaired'; unschedule?: boolean }
  | null;

type StatusMove = Extract<BoardMove, { kind: 'status' | 'newTask' }> | null;

const COLUMN_ORDER: Record<StatusColumn, number> = { LOADING: 0, UNLOADING: 1, FREE: 2 };

/**
 * Between status columns:
 *   Free → Loading             opens the new-task form (no trip yet);
 *   → Unloading               LOADED;
 *   → Free                    DELIVERED (finishes the current trip).
 * Unloading → Loading is not allowed (the load is on; the status menu on the
 * card can still send a trip back). Free → Unloading: no trip, not allowed.
 * Assigned / accepted trips sit in Loading too; ON_WAY etc. go via the menu.
 * `backward` = against the flow, the UI asks a second, sharper question.
 */
function statusMove(from: StatusColumn, to: StatusColumn): StatusMove {
  if (from === to) return null;
  if (from === 'FREE') return to === 'LOADING' ? { kind: 'newTask' } : null;
  const backward = COLUMN_ORDER[to] < COLUMN_ORDER[from];
  switch (to) {
    case 'LOADING':
      return null;
    case 'UNLOADING':
      return { kind: 'status', status: 'LOADED', backward };
    case 'FREE':
      return { kind: 'status', status: 'DELIVERED', backward: false };
  }
}

/**
 * Dropping a card on a column. Into 'Запланована': the truck is marked
 * planned (no status change). Out of it: back to its own status column just
 * takes the mark off; another status column also moves the trip.
 * Into 'Ремонт': the truck is marked under repair (with an open trip the card
 * stays in the trip's column). Out of it only to Free: the repair is over.
 */
export function boardMove(truck: Placed, to: BoardColumn): BoardMove {
  const from = displayColumn(truck);
  if (from === to) return null;
  if (to === 'REPAIR') return truck.repair ? null : { kind: 'repair' };
  if (from === 'REPAIR') {
    if (to !== 'FREE') return null;
    return truck.scheduled ? { kind: 'repaired', unschedule: true } : { kind: 'repaired' };
  }
  if (to === 'SCHEDULED') return { kind: 'schedule' };
  if (!truck.scheduled) return statusMove(truck.column, to);
  if (to === truck.column) return { kind: 'unschedule' };
  const move = statusMove(truck.column, to);
  return move && { ...move, unschedule: true };
}

/** '08:00–10:00', '08:00' or '' from a stop's time window. */
export function windowText(stop: Pick<BoardStop, 'windowStart' | 'windowEnd'>): string {
  if (stop.windowStart && stop.windowEnd) return `${stop.windowStart}–${stop.windowEnd}`;
  return stop.windowStart ?? stop.windowEnd ?? '';
}

/** The fixed way of an order, start to finish (the side status rail). */
export const FLOW_STEPS = [
  'ASSIGNED',
  'ACCEPTED',
  'TO_LOADING',
  'AT_LOADING',
  'LOADED',
  'TO_UNLOADING',
  'AT_UNLOADING',
  'DELIVERED',
] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];

/** Where a status puts the trip on the way (ON_WAY / ON_SITE depend on the load). */
export function flowIndex(status: TripStatus, loaded: boolean): number {
  switch (status) {
    case 'ASSIGNED':
      return 0;
    case 'ACCEPTED':
      return 1;
    case 'ON_WAY':
      return loaded ? 5 : 2;
    case 'ON_SITE':
      return loaded ? 6 : 3;
    case 'LOADED':
      return 4;
    case 'DELIVERED':
      return 7;
  }
}

/**
 * The order's steps from the start: each one passed (with when it was
 * reached — none if it was skipped), the current one, the rest ahead. A step
 * back clears the times after it, so the rail shows the run as it is now.
 */
export function flowSteps(history: {
  createdAt: string;
  events: { to: TripStatus; at: string; atUnloading?: boolean }[];
}): { step: FlowStep; state: 'done' | 'current' | 'ahead'; at: string | null }[] {
  const at: (string | null)[] = FLOW_STEPS.map(() => null);
  at[0] = history.createdAt;
  let current = 0;
  let loaded = false;
  for (const e of history.events) {
    // On site the event itself may say which place.
    loaded = e.atUnloading ?? loadedAfter(e.to, loaded);
    const i = flowIndex(e.to, loaded);
    for (let j = i + 1; j < at.length; j++) at[j] = null;
    at[i] = e.at;
    current = i;
  }
  return FLOW_STEPS.map((step, i) => ({
    step,
    state: i < current ? 'done' : i === current ? 'current' : 'ahead',
    at: i <= current ? at[i] : null,
  }));
}

/**
 * What the card's badge says: the board's `loaded` tells the two "on site"
 * places apart (the same rule the column follows).
 */
export const boardStage = (trip: { status: TripStatus; loaded?: boolean }): TripStage =>
  trip.status === 'ON_SITE' && trip.loaded ? 'ON_SITE_UNLOADING' : trip.status;

/** Whether the load is on after picking a stage: on site the stage itself says. */
export function loadedAfterStage(stage: TripStage, before = false): boolean {
  if (stage === 'ON_SITE_UNLOADING') return true;
  if (stage === 'ON_SITE') return false;
  return loadedAfter(stage, before);
}

/** The step of the way a stage stands for; a smaller one = a step back. */
export const stageIndex = (stage: TripStage, loaded = false): number =>
  stage === 'ON_SITE_UNLOADING' ? 6 : flowIndex(stage, loaded);

/** Picking `stage` for a trip goes against its way (the question is sharper). */
export const isStepBack = (trip: { status: TripStatus; loaded?: boolean }, stage: TripStage): boolean =>
  stageIndex(stage, loadedAfterStage(stage, trip.loaded)) < stageIndex(boardStage(trip), trip.loaded);

/** Trucks that ask for attention now: free for 2 h and more, or late. */
export const needAttention = (board: Pick<Board, 'now' | 'trucks'>): number =>
  board.trucks.filter((t) => t.trip?.late || idleHours(t, board.now) !== null).length;

/**
 * What to save after the cards of a column were put in a new order by hand
 * (`before` = the column as it was, top first): everything down to the lowest
 * card that moved or was placed earlier, the rest stays automatic. Nothing
 * moved = null.
 */
export function orderToSave(before: BoardTruck[], after: string[], col: BoardColumn): string[] | null {
  const moved = after.reduce((acc, id, i) => (before[i]?.id !== id ? i : acc), -1);
  if (moved < 0) return null;
  const pinned = new Set(before.filter((t) => isPinned(t, col)).map((t) => t.id));
  // The last one out of place only gave way: it sits where the order puts it.
  const last = after.reduce((acc, id, i) => (pinned.has(id) ? i : acc), moved);
  return after.slice(0, last + 1);
}
