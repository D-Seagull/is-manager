import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api } from '@/lib/api';
import { AppLanguage, UserStatus } from '@/lib/auth-api';

export interface PersonMini {
  id: string;
  firstName: string;
  lastName: string | null;
  avatar: string | null;
}

export interface PersonDetail {
  id: string;
  firstName: string;
  lastName: string | null;
  role: string;
  email: string | null;
  phone: string | null;
  avatar: string | null;
  language?: AppLanguage;
  status?: UserStatus | null;
  statusUntil?: string | null;
  isActive: boolean;
  // managerId — актуальний менеджер водія (менеджер його вантажівки).
  currentTruck?: { id: string; plate: string; status: string; managerId?: string | null } | null;
  // Менеджерські поля (бекенд повертає їх для MANAGER/TEAMLEAD/ADMIN на /users/:id).
  teamlead?: PersonMini | null;
  assignedTrucks?: {
    id: string;
    plate: string;
    status: string;
    currentDriver: PersonMini | null;
  }[];
}

export function useUserDetail(id: string | null | undefined) {
  return useQuery<PersonDetail>({
    queryKey: ['user', id],
    queryFn: async () => {
      const res = await api.get(`/users/${id}`);
      return res.data;
    },
    enabled: !!id,
  });
}

export interface UserRating {
  id: string;
  score: number;
  comment: string | null;
  anonymous: boolean;
  createdAt: string;
  ratedBy: {
    id: string;
    firstName: string;
    lastName: string | null;
    avatar: string | null;
    role: string;
  } | null;
}

export interface RatingsResponse {
  ratings: UserRating[];
  averageRating: number | null;
  ratingCount: number;
}

/** Оцінки користувача. kind='driver' → /ratings (водій), 'manager' → /manager-ratings. */
export function useUserRatings(id: string | null | undefined, kind: 'driver' | 'manager') {
  const path = kind === 'driver' ? 'ratings' : 'manager-ratings';
  return useQuery<RatingsResponse>({
    queryKey: ['user-ratings', kind, id],
    queryFn: async () => {
      const res = await api.get(`/users/${id}/${path}`);
      return res.data;
    },
    enabled: !!id,
  });
}

/** Менеджер оцінює водія (POST /users/:id/ratings). Оцінювати менеджерів можуть лише водії. */
export function useRateDriver(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { score: number; comment?: string; anonymous?: boolean }) => {
      const res = await api.post(`/users/${id}/ratings`, data);
      return res.data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['user-ratings', 'driver', id] });
      qc.invalidateQueries({ queryKey: ['user', id] });
    },
  });
}

export function useCreateDriver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: {
      firstName: string;
      lastName?: string | null;
      phone: string;
      /** Driver app language (UK/EN/PL/LT/RU); the server defaults to EN. */
      language?: string;
    }) => {
      const res = await api.post('/users/driver', data);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['company-users'] }),
  });
}

export function useCreateManager() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (data: { email: string; phone: string; firstName?: string; lastName?: string | null }) => {
      const res = await api.post('/users/manager', data);
      return res.data;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['company-users'] }),
  });
}

export function useSetUserActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, active }: { id: string; active: boolean }) => {
      const res = await api.patch(`/users/${id}/${active ? 'activate' : 'deactivate'}`);
      return res.data;
    },
    onSuccess: (_d, { id }) => {
      qc.invalidateQueries({ queryKey: ['company-users'] });
      qc.invalidateQueries({ queryKey: ['user', id] });
    },
  });
}

/** Новий номер водія (його логін) — PATCH /users/:id, як на вебі. */
export function useUpdateUserPhone() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, phone }: { id: string; phone: string }) => {
      const res = await api.patch(`/users/${id}`, { phone });
      return res.data;
    },
    // Номер видно ще в списках людей, чатах і картках вантажівок.
    onSuccess: async (_d, { id }) => {
      for (const key of ['company-users', 'conversations', 'truck', 'trucks-all', 'trucks-my']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
      // Чекаємо картку, щоб після збереження не блимнув старий номер.
      await qc.invalidateQueries({ queryKey: ['user', id] });
    },
  });
}

/** Ім'я / прізвище людини з картки — PATCH /users/:id, як на вебі. */
export function useUpdateUserName() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, firstName, lastName }: { id: string; firstName: string; lastName: string | null }) => {
      const res = await api.patch(`/users/${id}`, { firstName, lastName });
      return res.data;
    },
    // Ім'я видно в списках людей, чатах і картках вантажівок.
    onSuccess: async (_d, { id }) => {
      for (const key of ['company-users', 'conversations', 'truck', 'trucks-all', 'trucks-my']) {
        void qc.invalidateQueries({ queryKey: [key] });
      }
      await qc.invalidateQueries({ queryKey: ['user', id] });
    },
  });
}

/** Мова водія — PATCH /users/:id, як на вебі. Застосунок водія підхоплює її
 *  одразу (подія `profileUpdated`). */
export function useUpdateUserLanguage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, language }: { id: string; language: string }) => {
      const res = await api.patch(`/users/${id}`, { language });
      return res.data;
    },
    onSuccess: async (_d, { id }) => {
      void qc.invalidateQueries({ queryKey: ['company-users'] });
      await qc.invalidateQueries({ queryKey: ['user', id] });
    },
  });
}

/**
 * Код входу для водія, якому не приходить SMS: закріплений менеджер створює
 * одноразовий код і диктує його. Бекенд відмовляє всім іншим.
 */
const loginCodeRequestKey = (driverId: string) => ['login-code-request', driverId] as const;

export function useIssueDriverLoginCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (driverId: string) => {
      const res = await api.post<{ code: string; expiresAt: string }>(
        `/auth/driver/${driverId}/login-code`,
      );
      return res.data;
    },
    // Один запит — один код: бекенд закриває запит, кнопка зникає одразу.
    onSuccess: async (_d, driverId) => {
      const queryKey = loginCodeRequestKey(driverId);
      await qc.cancelQueries({ queryKey });
      qc.setQueryData(queryKey, { pending: false });
    },
  });
}


/**
 * Чи просить водій зараз ЦЬОГО менеджера про код («Попросити код у
 * менеджера» на екрані входу)? Кнопка «Згенерувати код» видна лише тоді.
 * Опитується, поки картка відкрита (як на вебі). Вимкнена функція чи чужий
 * водій — бекенд просто відповідає `pending: false`.
 */
export function useLoginCodeRequest(driverId: string | undefined) {
  return useQuery<{ pending: boolean; expiresAt?: string }>({
    queryKey: loginCodeRequestKey(driverId ?? ''),
    queryFn: async () => (await api.get(`/auth/driver/${driverId}/login-code-request`)).data,
    enabled: !!driverId,
    refetchInterval: 5_000,
  });
}

export interface Company {
  id: string;
  name: string;
  accountingEmail: string | null;
  hrEmail: string | null;
  directorEmail: string | null;
}

export function useCompany() {
  return useQuery<Company>({
    queryKey: ['company'],
    queryFn: async () => {
      const res = await api.get('/companies');
      return res.data;
    },
  });
}

export function useUpdateCompany() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: Partial<Pick<Company, 'name' | 'accountingEmail' | 'hrEmail' | 'directorEmail'>>) => {
      const res = await api.patch('/companies', payload);
      return res.data as Company;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['company'] }),
  });
}
