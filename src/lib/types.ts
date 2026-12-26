import { TripStatus } from '@/constants/trip-status';

// PARKING / CROSSING came with the dispatcher's planner (see lib/stop-types).
export type StopType = 'LOADING' | 'UNLOADING' | 'WAYPOINT' | 'PARKING' | 'CROSSING';
export type TruckStatus = 'AVAILABLE' | 'ON_TRIP' | 'REPAIR';

export interface TruckNote {
  id: string;
  truckId: string;
  userId: string;
  content: string;
  createdAt: string;
  user: { id: string; firstName: string; lastName: string | null; role: string };
}

export interface TripStop {
  id: string;
  tripId: string;
  type: StopType;
  order: number;
  name: string | null; // мітка для WAYPOINT (напр. "Кастомс")
  address: string | null;
  ref: string | null;
  coords: string | null;
  windowDate: string | null; // "YYYY-MM-DD"
  windowStart: string | null; // "HH:mm"
  windowEnd: string | null; // "HH:mm"
  windowEndDate?: string | null; // "YYYY-MM-DD" when the window runs overnight
}

export interface TripDocument {
  id: string;
  tripId: string;
  fileName: string;
  fileUrl: string;
  fileType: 'PHOTO' | 'DOCUMENT' | 'AUDIO';
  uploadedBy: string;
  createdAt: string;
}

export interface Trip {
  id: string;
  title: string;
  status: TripStatus;
  /** With ON_SITE: at the unloading place (else at loading) — tripStage(). */
  atUnloading?: boolean;
  notes: string | null;
  /** Trip conditions (ADR, TEMPERATURE …), see lib/stop-types TRIP_CONDITIONS. */
  conditions?: string[];
  orderNumber: string | null;
  createdAt: string;
  updatedAt: string;
  driver: { id: string; firstName: string; lastName: string | null; phone: string | null } | null;
  // managerId decides who may delete the trip: the truck's current
  // manager, or a teamlead. Sent by the API so the UI need not ask.
  truck: { id: string; plate: string; managerId: string | null } | null;
  manager: { id: string; firstName: string; lastName: string | null };
  stops: TripStop[];
  documents: TripDocument[];
  /** Set → the trip is "Deleted": read-only, never active/current. */
  deletedAt?: string | null;
  deletedBy?: { id: string; firstName: string; lastName: string | null } | null;
}
