/**
 * Chamada do orders-service ao users-service.
 *
 * Propaga o token do cliente e o `x-request-id`, e traduz as falhas do upstream
 * para erros do próprio orders-service.
 */
import { HttpError } from '../shared/errors';

export interface UsersGatewayConfig {
  readonly usersUrl: string;
  readonly timeoutMs: number;
}

export interface CallContext {
  readonly authorization: string;
  readonly requestId: string;
}

function upstreamTimeout(): HttpError {
  return new HttpError(504, 'UPSTREAM_TIMEOUT', 'O users-service não respondeu a tempo');
}

function upstreamUnavailable(detail: string): HttpError {
  return new HttpError(503, 'UPSTREAM_UNAVAILABLE', `O users-service está indisponível: ${detail}`);
}

function isTimeout(error: unknown): boolean {
  return error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
}

export class UsersGateway {
  constructor(private readonly config: UsersGatewayConfig) {}

  /** Garante que o usuário existe. Lança 422, 503 ou 504 conforme a resposta do upstream. */
  async ensureUserExists(userId: string, ctx: CallContext): Promise<void> {
    const url = `${this.config.usersUrl}/users/${encodeURIComponent(userId)}`;
    let response: Response;
    try {
      response = await fetch(url, {
        headers: {
          accept: 'application/json',
          authorization: ctx.authorization,
          'x-request-id': ctx.requestId,
        },
        signal: AbortSignal.timeout(this.config.timeoutMs),
      });
      // Consome o corpo dentro do mesmo prazo para liberar a conexão.
      await response.arrayBuffer();
    } catch (error) {
      if (isTimeout(error)) throw upstreamTimeout();
      throw upstreamUnavailable('falha de conexão');
    }

    if (response.ok) return;
    if (response.status === 404) {
      throw new HttpError(422, 'USER_NOT_FOUND', `Usuário ${userId} não existe`, [
        { field: 'userId', message: 'usuário não encontrado' },
      ]);
    }
    if (response.status >= 500) throw upstreamUnavailable(`status ${response.status}`);
    throw new HttpError(502, 'UPSTREAM_ERROR', `Resposta inesperada do users-service: status ${response.status}`);
  }
}
