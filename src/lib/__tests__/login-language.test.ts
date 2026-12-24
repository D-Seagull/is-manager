import { beforeEach, expect, it, vi } from 'vitest';

import type { AuthUser } from '@/lib/auth-api';
import { setAppLanguage } from '@/lib/i18n';
import {
  pickLoginLanguage,
  readLoginLanguage,
  saveLoginLanguage,
} from '@/lib/login-language';

const { mockStore, mockUpdateMe } = vi.hoisted(() => ({
  mockStore: new Map<string, string>(),
  mockUpdateMe: vi.fn(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => mockStore.get(k) ?? null,
    setItem: async (k: string, v: string) => void mockStore.set(k, v),
    removeItem: async (k: string) => void mockStore.delete(k),
  },
}));
vi.mock('@/lib/auth-api', () => ({ updateMe: mockUpdateMe }));
vi.mock('@/lib/i18n', () => ({ setAppLanguage: vi.fn() }));

const user = { id: 'u1', role: 'MANAGER', uiLocale: 'UK' } as unknown as AuthUser;

beforeEach(() => {
  mockStore.clear();
  vi.clearAllMocks();
});

it('applies the pick at once and keeps it until it is saved', async () => {
  pickLoginLanguage('pl');
  expect(setAppLanguage).toHaveBeenCalledWith('pl');
  expect(await readLoginLanguage()).toBe('PL');
});

it('saves the pick to the profile and forgets it', async () => {
  pickLoginLanguage('pl');
  const saved = { ...user, uiLocale: 'PL' };
  mockUpdateMe.mockResolvedValueOnce(saved);
  expect(await saveLoginLanguage('PL', user)).toBe(saved);
  expect(mockUpdateMe).toHaveBeenCalledWith({ uiLocale: 'PL', language: 'PL' });
  expect(await readLoginLanguage()).toBeNull();
});

it('keeps the pick when the save fails', async () => {
  pickLoginLanguage('pl');
  mockUpdateMe.mockRejectedValueOnce(new Error('offline'));
  expect(await saveLoginLanguage('PL', user)).toBeNull();
  expect(await readLoginLanguage()).toBe('PL');
});

it('does not call the server when the profile already has it', async () => {
  pickLoginLanguage('uk');
  expect(await saveLoginLanguage('UK', user)).toBeNull();
  expect(mockUpdateMe).not.toHaveBeenCalled();
  expect(await readLoginLanguage()).toBeNull();
});

it('saves German as the interface language only', async () => {
  mockUpdateMe.mockResolvedValueOnce({ ...user, uiLocale: 'DE' });
  await saveLoginLanguage('DE', user);
  expect(mockUpdateMe).toHaveBeenCalledWith({ uiLocale: 'DE' });
});
