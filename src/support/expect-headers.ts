import type { ApiResponse } from '../clients';

/**
 * Falha o teste se a resposta não trouxer os headers comuns a todas as rotas:
 * `x-request-id` sempre, e `content-type` JSON quando há corpo.
 * O valor do `x-request-id` é assunto do teste, que sabe se enviou um.
 */
export function expectCommonHeaders(response: ApiResponse<unknown>): void {
  const violations: string[] = [];

  if (!response.headers['x-request-id']?.trim()) {
    violations.push('x-request-id: header obrigatório ausente ou vazio');
  }

  const contentType = response.headers['content-type'];
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase();
  if (response.rawBody.length > 0 && mediaType !== 'application/json') {
    violations.push(
      `content-type: deve ser application/json quando há corpo (recebido: ${contentType ?? 'ausente'})`,
    );
  }

  if (violations.length === 0) return;

  const error = new Error(
    [
      `Headers fora do contrato: ${response.method} ${response.url} (status ${response.status})`,
      ...violations.map((violation) => `  - ${violation}`),
    ].join('\n'),
  );
  // Remove este helper da pilha, para o relatório apontar a linha do spec.
  Error.captureStackTrace(error, expectCommonHeaders);
  throw error;
}
