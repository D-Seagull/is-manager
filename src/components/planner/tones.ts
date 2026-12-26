import type { BoardColumn } from '@/lib/planner';

/** The dot, the stripe and (thinned) the background of a column — as on the web. */
export const COLUMN_COLOR: Record<BoardColumn, string> = {
  FREE: '#64748B',
  LOADING: '#F97316',
  UNLOADING: '#A855F7',
  SCHEDULED: '#10B981',
  REPAIR: '#EF4444',
};

type Scheme = 'light' | 'dark';

/** "Standing too long" and other things to notice. */
export const amber = (scheme: Scheme) =>
  scheme === 'dark'
    ? { fg: '#FCD34D', bg: 'rgba(245,158,11,0.18)', card: '#2A2416', border: 'rgba(245,158,11,0.5)' }
    : { fg: '#7A4308', bg: '#FCE9C6', card: '#FFF8EA', border: '#E8B45A' };

export const red = (scheme: Scheme) =>
  scheme === 'dark'
    ? { fg: '#FCA5A5', bg: 'rgba(239,68,68,0.18)', border: 'rgba(239,68,68,0.55)' }
    : { fg: '#B42318', bg: '#FDE8E6', border: '#E9A39D' };

export const green = (scheme: Scheme) =>
  scheme === 'dark' ? { fg: '#86EFAC', bg: 'rgba(34,197,94,0.16)' } : { fg: '#166534', bg: '#E4F8EC' };
