import type { TokenRequest } from '../clients/types';
import { env } from '../config/env';

/** Pedido de token válido, com as credenciais do ambiente. */
export function buildTokenRequest(overrides: Partial<TokenRequest> = {}): TokenRequest {
  return {
    clientId: env.clientId,
    clientSecret: env.clientSecret,
    ...overrides,
  };
}
