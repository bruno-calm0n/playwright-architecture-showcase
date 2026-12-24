import { expect } from '@playwright/test';
import type { ApiResponse } from '../clients';
import { errorSchema } from '../schemas';
import { expectSchema } from './expect-schema';

export type AuthErrorCode = 'MISSING_TOKEN' | 'INVALID_TOKEN' | 'TOKEN_EXPIRED' | 'INVALID_AUTH_SCHEME';

/** Verifica a recusa completa de uma rota protegida: status, corpo no formato padrão e headers. */
export function expectUnauthorized(response: ApiResponse<unknown>, code: AuthErrorCode): void {
  expect(response.status, `status de ${response.method} ${response.url}`).toBe(401);
  expectSchema(response, errorSchema);
  expect(response.error?.code).toBe(code);
  // Indica ao cliente qual esquema de autenticação a rota exige.
  expect(response.headers['www-authenticate']).toBe('Bearer');
  expect(response.headers['content-type']).toContain('application/json');
  expect(response.headers['x-request-id']).toBeTruthy();
}
