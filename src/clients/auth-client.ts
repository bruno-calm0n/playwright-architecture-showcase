import { BaseClient, type ApiResponse, type RequestOptions } from './base-client';
import type { TokenRequest, TokenResponse } from './types';

/** `POST /auth/token`. Rota pública: as chamadas saem sem token. */
export class AuthClient extends BaseClient {
  issueToken(input: TokenRequest, options: RequestOptions = {}): Promise<ApiResponse<TokenResponse>> {
    return this.send('POST', '/auth/token', { token: null, ...options, data: input });
  }
}
