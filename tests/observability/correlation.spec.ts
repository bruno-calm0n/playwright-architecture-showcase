import { randomUUID } from 'node:crypto';
import type { ApiResponse, OrdersClient, RequestOptions, UsersClient } from '../../src/clients';
import { buildOrder, uniqueId } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { expectCommonHeaders } from '../../src/support';

interface Clients {
  readonly usersClient: UsersClient;
  readonly ordersClient: OrdersClient;
}

interface Scenario {
  readonly title: string;
  readonly status: number;
  readonly send: (clients: Clients, options?: RequestOptions) => Promise<ApiResponse<unknown>>;
}

interface Service {
  readonly name: string;
  readonly scenarios: readonly Scenario[];
}

/** Nenhum cenário cria dados, então não há o que limpar. */
const services: readonly Service[] = [
  {
    name: 'users-service',
    scenarios: [
      { title: 'sucesso', status: 200, send: ({ usersClient }, options) => usersClient.listUsers({ limit: 1 }, options) },
      {
        title: 'dados inválidos',
        status: 400,
        send: ({ usersClient }, options) => usersClient.listUsers({ limit: 0 }, options),
      },
      {
        title: 'sem token',
        status: 401,
        send: ({ usersClient }, options) => usersClient.listUsers({}, { ...options, token: null }),
      },
      {
        title: 'recurso inexistente',
        status: 404,
        send: ({ usersClient }, options) => usersClient.getUser(randomUUID(), options),
      },
    ],
  },
  {
    name: 'orders-service',
    scenarios: [
      {
        title: 'sucesso',
        status: 200,
        send: ({ ordersClient }, options) => ordersClient.listOrders({ limit: 1 }, options),
      },
      {
        title: 'dados inválidos',
        status: 400,
        send: ({ ordersClient }, options) => ordersClient.listOrders({ limit: 0 }, options),
      },
      {
        title: 'sem token',
        status: 401,
        send: ({ ordersClient }, options) => ordersClient.listOrders({}, { ...options, token: null }),
      },
      {
        title: 'recurso inexistente',
        status: 404,
        send: ({ ordersClient }, options) => ordersClient.getOrder(randomUUID(), options),
      },
      {
        // Espera a resposta do users-service, o que intercala requisições no caso concorrente.
        title: 'usuário do pedido inexistente',
        status: 422,
        send: ({ ordersClient }, options) => ordersClient.createOrder(buildOrder(randomUUID()), options),
      },
    ],
  },
];

const invalidIds: ReadonlyArray<{ readonly title: string; readonly value: string }> = [
  { title: 'vazio', value: '' },
  { title: 'com espaço no meio', value: 'req 123' },
  { title: 'com caractere fora do permitido', value: 'req/123' },
  { title: 'com 129 caracteres', value: 'a'.repeat(129) },
];

function withRequestId(requestId: string): RequestOptions {
  return { headers: { 'x-request-id': requestId } };
}

for (const { name, scenarios } of services) {
  test.describe(`Observabilidade: correlação no ${name}`, { tag: '@regression' }, () => {
    for (const { title, status, send } of scenarios) {
      test(`devolve o x-request-id enviado: ${title} (${status})`, async ({ usersClient, ordersClient }) => {
        const requestId = uniqueId('req');

        const response = await send({ usersClient, ordersClient }, withRequestId(requestId));

        expect(response.status).toBe(status);
        expectCommonHeaders(response);
        expect(response.headers['x-request-id']).toBe(requestId);
      });
    }

    test('gera um x-request-id diferente por requisição quando o cliente não envia', async ({
      usersClient,
      ordersClient,
    }) => {
      const generatedIds: Array<string | undefined> = [];
      // Duas rodadas cobrem repetição na mesma rota, além de entre sucesso e erro.
      for (const { status, send } of [...scenarios, ...scenarios]) {
        const response = await send({ usersClient, ordersClient });
        expect(response.status).toBe(status);
        expectCommonHeaders(response);
        generatedIds.push(response.headers['x-request-id']);
      }

      expect(new Set(generatedIds).size).toBe(generatedIds.length);
    });

    test('aceita x-request-id no limite de 128 caracteres, com todos os símbolos permitidos', async ({
      usersClient,
      ordersClient,
    }) => {
      const requestId = `${uniqueId('req')}_.:-`.padEnd(128, 'Z');

      const response = await scenarios[0]!.send({ usersClient, ordersClient }, withRequestId(requestId));

      expect(response.status).toBe(200);
      expect(response.headers['x-request-id']).toBe(requestId);
    });

    for (const { title, value } of invalidIds) {
      test(`substitui x-request-id inválido: ${title}`, async ({ usersClient, ordersClient }) => {
        const response = await scenarios[0]!.send({ usersClient, ordersClient }, withRequestId(value));

        // Um id inválido não derruba a requisição: só não é aproveitado, nem truncado.
        expect(response.status).toBe(200);
        expectCommonHeaders(response);
        expect(value).not.toContain(response.headers['x-request-id']);
      });
    }

    test('não mistura ids de requisições concorrentes', async ({ usersClient, ordersClient }) => {
      const requests = Array.from({ length: 4 }, () => scenarios)
        .flat()
        .map((scenario) => ({ ...scenario, requestId: uniqueId('req') }));

      const responses = await Promise.all(
        requests.map(({ send, requestId }) => send({ usersClient, ordersClient }, withRequestId(requestId))),
      );

      expect(
        responses.map(({ status, headers }) => ({ status, requestId: headers['x-request-id'] })),
      ).toEqual(requests.map(({ status, requestId }) => ({ status, requestId })));
    });
  });
}

test.describe('Observabilidade: correlação em resposta sem corpo', { tag: '@regression' }, () => {
  test('devolve o x-request-id enviado no 204 da remoção de usuário', async ({ usersClient, createUser }) => {
    const user = await createUser();
    const requestId = uniqueId('req');

    const response = await usersClient.deleteUser(user.id, withRequestId(requestId));

    expect(response.status).toBe(204);
    expectCommonHeaders(response);
    expect(response.headers['x-request-id']).toBe(requestId);
  });
});
