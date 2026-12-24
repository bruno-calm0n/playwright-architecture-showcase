import type { ApiResponse } from '../../src/clients';
import { expect, test } from '../../src/fixtures';
import { expectCommonHeaders } from '../../src/support';

/** Resposta montada em memória: estes testes verificam o helper, e não os serviços. */
function responseWith(headers: Record<string, string>, rawBody = '{}'): ApiResponse<unknown> {
  return {
    method: 'GET',
    url: 'http://localhost/recurso',
    status: 200,
    ok: true,
    headers,
    body: undefined,
    error: undefined,
    rawBody,
    durationMs: 0,
  };
}

test.describe('Suporte: expectCommonHeaders', () => {
  test('aceita JSON com charset e x-request-id', () => {
    const headers = { 'content-type': 'application/json; charset=utf-8', 'x-request-id': 'req-1' };

    expect(() => expectCommonHeaders(responseWith(headers))).not.toThrow();
  });

  test('dispensa content-type em resposta sem corpo, mas não o x-request-id', () => {
    expect(() => expectCommonHeaders(responseWith({ 'x-request-id': 'req-1' }, ''))).not.toThrow();
    expect(() => expectCommonHeaders(responseWith({}, ''))).toThrow('x-request-id');
  });

  test('lista todos os headers fora do contrato e identifica a requisição', () => {
    const headers = { 'content-type': 'text/html', 'x-request-id': ' ' };

    expect(() => expectCommonHeaders(responseWith(headers))).toThrow(
      [
        'Headers fora do contrato: GET http://localhost/recurso (status 200)',
        '  - x-request-id: header obrigatório ausente ou vazio',
        '  - content-type: deve ser application/json quando há corpo (recebido: text/html)',
      ].join('\n'),
    );
  });
});
