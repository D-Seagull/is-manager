import { describe, expect, it } from 'vitest';
import { AxiosError, AxiosHeaders } from 'axios';

import { apiErrorMessage } from '../api-error';

const withBody = (data: unknown) =>
  new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
    status: 401,
    statusText: '',
    data,
    headers: {},
    config: { headers: new AxiosHeaders() },
  });

describe('apiErrorMessage', () => {
  it('reads the nested shape prod sends for 401', () => {
    const e = withBody({ message: { message: 'Логін або пароль невірні', error: 'Unauthorized' } });
    expect(apiErrorMessage(e, 'fb')).toBe('Логін або пароль невірні');
  });
  it('reads a string and an array', () => {
    expect(apiErrorMessage(withBody({ message: 'x' }), 'fb')).toBe('x');
    expect(apiErrorMessage(withBody({ message: ['a', 'b'] }), 'fb')).toBe('a');
  });
  it('never returns an object or a raw key', () => {
    expect(apiErrorMessage(withBody({ message: { code: 'X' } }), 'fb')).toBe('fb');
    expect(apiErrorMessage(withBody({ message: 'errors.phoneFormat' }), 'fb')).toBe('fb');
    expect(apiErrorMessage(new Error('x'), 'fb')).toBe('fb');
  });
});
