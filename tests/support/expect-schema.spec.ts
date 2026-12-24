import type { ApiResponse } from '../../src/clients';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, userSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

/** Resposta montada em memória: estes testes verificam o helper, e não os serviços. */
function responseWith(body: unknown): ApiResponse<unknown> {
  return {
    method: 'GET',
    url: 'http://localhost/recurso',
    status: 200,
    ok: true,
    headers: {},
    body,
    error: undefined,
    rawBody: JSON.stringify(body) ?? '',
    durationMs: 0,
  };
}

const validUser = {
  id: '3f2b8c1e-5a4d-4e6f-8a7b-9c0d1e2f3a4b',
  email: 'ana@example.test',
  name: 'Ana',
  role: 'customer',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};

/** Violações listadas na mensagem de erro, sem o cabeçalho. */
function violationsOf(body: unknown, schema: Parameters<typeof expectSchema>[1]): string[] {
  try {
    expectSchema(responseWith(body), schema);
  } catch (error) {
    return (error as Error).message.split('\n').slice(1).map((line) => line.replace('  - ', ''));
  }
  return [];
}

test.describe('Suporte: expectSchema', () => {
  test('aceita corpo que segue o contrato', () => {
    expect(violationsOf(validUser, userSchema)).toEqual([]);
  });

  test('identifica a requisição e o schema na mensagem', () => {
    expect(() => expectSchema(responseWith({}), userSchema)).toThrow(
      'Contrato violado: GET http://localhost/recurso (status 200) não segue o schema "usuário"',
    );
  });

  test('lista todas as violações com campo, regra e valor recebido', () => {
    const { name: _name, ...withoutName } = validUser;
    const body = { ...withoutName, id: '123', role: 'root', createdAt: '2026-13-01T10:00:00.000Z', password: 'x' };

    expect(violationsOf(body, userSchema).sort()).toEqual([
      'createdAt: deve estar no formato iso-date-time (recebido: "2026-13-01T10:00:00.000Z")',
      'id: deve estar no formato uuid (recebido: "123")',
      'name: campo obrigatório ausente',
      'password: campo fora do contrato',
      'role: deve ser um destes valores: admin, customer (recebido: "root")',
    ]);
  });

  test('aponta o índice do item dentro de listas', () => {
    const order = {
      id: validUser.id,
      userId: validUser.id,
      items: [{ sku: 'A', qty: '2', unitPrice: -1 }],
      total: 10,
      status: 'created',
      createdAt: validUser.createdAt,
      updatedAt: validUser.updatedAt,
    };

    expect(violationsOf({ data: [order], page: 1, limit: 20, total: 1 }, orderPageSchema)).toEqual([
      'data[0].items[0].qty: deve ser do tipo integer (recebido: "2")',
      'data[0].items[0].unitPrice: deve ser >= 0 (recebido: -1)',
    ]);
  });

  test('rejeita details nulo ou vazio no formato de erro', () => {
    const errorWith = (details: unknown) => ({ error: { code: 'ANY_ERROR', message: 'Falha', details } });

    expect(violationsOf(errorWith(null), errorSchema)).toEqual([
      'error.details: deve ser do tipo array (recebido: null)',
    ]);
    expect(violationsOf(errorWith([]), errorSchema)).toEqual([
      'error.details: deve ter no mínimo 1 itens (recebido: [])',
    ]);
  });

  test('rejeita resposta sem corpo', () => {
    expect(violationsOf(undefined, userSchema)).toEqual(['corpo: deve ser do tipo object (recebido: undefined)']);
  });
});
