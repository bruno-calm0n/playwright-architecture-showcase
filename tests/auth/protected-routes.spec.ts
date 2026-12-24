import { randomUUID } from 'node:crypto';
import type { ApiResponse, AuthClient, OrdersClient, RequestOptions, UsersClient } from '../../src/clients';
import { buildOrder, buildTokenRequest, buildUser } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { orderPageSchema, tokenSchema, userPageSchema } from '../../src/schemas';
import { expectSchema, expectUnauthorized, signWithUnknownKey, tamperClaims, type AuthErrorCode } from '../../src/support';

/** Envia a requisição sem o header Authorization. */
const withoutToken: RequestOptions = { token: null };

interface Clients {
  readonly usersClient: UsersClient;
  readonly ordersClient: OrdersClient;
}

interface AuthSource {
  /** Token válido, ponto de partida das adulterações. */
  readonly accessToken: string;
  readonly authClient: AuthClient;
}

interface AuthProblem {
  readonly title: string;
  readonly code: AuthErrorCode;
  readonly buildOptions: (source: AuthSource) => RequestOptions | Promise<RequestOptions>;
}

async function issueWithTtl(authClient: AuthClient, ttlSeconds: number): Promise<string> {
  const response = await authClient.issueToken(buildTokenRequest({ ttlSeconds }));
  expect(response.status).toBe(200);
  expectSchema(response, tokenSchema);
  return response.body.accessToken;
}

const authProblems: readonly AuthProblem[] = [
  { title: 'sem token', code: 'MISSING_TOKEN', buildOptions: () => withoutToken },
  {
    // O token é válido: só o esquema pode causar a recusa.
    title: 'token válido no esquema Basic',
    code: 'INVALID_AUTH_SCHEME',
    buildOptions: ({ accessToken }) => ({ headers: { authorization: `Basic ${accessToken}` } }),
  },
  {
    title: 'esquema Bearer sem token',
    code: 'INVALID_TOKEN',
    buildOptions: () => ({ headers: { authorization: 'Bearer' } }),
  },
  { title: 'token malformado', code: 'INVALID_TOKEN', buildOptions: () => ({ token: 'nao-e-um-token' }) },
  {
    title: 'token assinado com outra chave',
    code: 'INVALID_TOKEN',
    buildOptions: ({ accessToken }) => ({ token: signWithUnknownKey(accessToken) }),
  },
  {
    title: 'token expirado',
    code: 'TOKEN_EXPIRED',
    buildOptions: async ({ authClient }) => ({ token: await issueWithTtl(authClient, -60) }),
  },
  {
    // Limite exato: o token deixa de valer no próprio segundo da expiração.
    title: 'token com ttlSeconds 0',
    code: 'TOKEN_EXPIRED',
    buildOptions: async ({ authClient }) => ({ token: await issueWithTtl(authClient, 0) }),
  },
  {
    title: 'token expirado com a validade adulterada no payload',
    code: 'INVALID_TOKEN',
    buildOptions: async ({ authClient }) => {
      const expired = await issueWithTtl(authClient, -60);
      return { token: tamperClaims(expired, { exp: Math.floor(Date.now() / 1000) + 3600 }) };
    },
  },
];

interface ProtectedRoute {
  readonly title: string;
  readonly call: (clients: Clients, options: RequestOptions) => Promise<ApiResponse<unknown>>;
}

/**
 * A avaliação do token é a mesma em todas as rotas de um serviço, então todos os
 * problemas são testados em uma rota de cada serviço. Já a exigência de token é
 * definida rota a rota, e por isso as demais são cobertas com um único problema.
 */
const listRoutes: readonly ProtectedRoute[] = [
  { title: 'GET /users', call: ({ usersClient }, options) => usersClient.listUsers({ limit: 1 }, options) },
  { title: 'GET /orders', call: ({ ordersClient }, options) => ordersClient.listOrders({ limit: 1 }, options) },
];

for (const { title: route, call } of listRoutes) {
  test.describe(`Autenticação: ${route}`, { tag: '@regression' }, () => {
    for (const { title, code, buildOptions } of authProblems) {
      test(`recusa ${title} (401 ${code})`, async ({ usersClient, ordersClient, authClient, accessToken }) => {
        const options = await buildOptions({ accessToken, authClient });

        const response = await call({ usersClient, ordersClient }, options);

        expectUnauthorized(response, code);
      });
    }
  });
}

const readByIdRoutes: readonly ProtectedRoute[] = [
  { title: 'GET /users/:id', call: ({ usersClient }, options) => usersClient.getUser(randomUUID(), options) },
  { title: 'GET /orders/:id', call: ({ ordersClient }, options) => ordersClient.getOrder(randomUUID(), options) },
];

test.describe('Autenticação: leitura por id sem token', { tag: '@regression' }, () => {
  for (const { title, call } of readByIdRoutes) {
    // 404 aqui revelaria a quem não se autenticou quais ids existem.
    test(`${title} de recurso inexistente responde 401, e não 404`, async ({ usersClient, ordersClient }) => {
      const response = await call({ usersClient, ordersClient }, withoutToken);

      expectUnauthorized(response, 'MISSING_TOKEN');
    });
  }
});

// Todos os dados enviados são válidos: se a escrita ocorresse, o efeito apareceria na leitura seguinte.
test.describe('Autenticação: escrita sem token não tem efeito', { tag: '@regression' }, () => {
  test('POST /users não cria o usuário', { tag: '@smoke' }, async ({ usersClient }) => {
    const input = buildUser();

    const response = await usersClient.createUser(input, withoutToken);

    expectUnauthorized(response, 'MISSING_TOKEN');
    const users = await usersClient.listUsers({ q: input.email });
    expect(users.status).toBe(200);
    expectSchema(users, userPageSchema);
    expect(users.body.total).toBe(0);
  });

  test('PATCH /users/:id não altera o usuário', async ({ usersClient, createUser }) => {
    const user = await createUser();

    const response = await usersClient.updateUser(user.id, { name: 'Nome Invasor' }, withoutToken);

    expectUnauthorized(response, 'MISSING_TOKEN');
    const found = await usersClient.getUser(user.id);
    expect(found.body).toEqual(user);
  });

  test('DELETE /users/:id não remove o usuário', async ({ usersClient, createUser }) => {
    const user = await createUser();

    const response = await usersClient.deleteUser(user.id, withoutToken);

    expectUnauthorized(response, 'MISSING_TOKEN');
    const found = await usersClient.getUser(user.id);
    expect(found.status).toBe(200);
    expect(found.body).toEqual(user);
  });

  test('POST /admin/faults não injeta a falha', async ({ usersClient, createUser }) => {
    const user = await createUser();

    const response = await usersClient.injectFault({ userId: user.id, status: 503 }, withoutToken);

    expectUnauthorized(response, 'MISSING_TOKEN');
    const found = await usersClient.getUser(user.id);
    expect(found.status).toBe(200);
  });

  test('DELETE /admin/faults/:userId não remove a falha', async ({ usersClient, createUser }) => {
    const user = await createUser();
    const injected = await usersClient.injectFault({ userId: user.id, status: 503 });
    expect(injected.status).toBe(201);

    try {
      const response = await usersClient.clearFault(user.id, withoutToken);

      expectUnauthorized(response, 'MISSING_TOKEN');
      const found = await usersClient.getUser(user.id);
      expect(found.status).toBe(503);
    } finally {
      await usersClient.clearFault(user.id);
    }
  });

  test('POST /orders não cria o pedido', async ({ ordersClient, createUser }) => {
    const user = await createUser();

    const response = await ordersClient.createOrder(buildOrder(user.id), withoutToken);

    expectUnauthorized(response, 'MISSING_TOKEN');
    const orders = await ordersClient.listOrders({ userId: user.id });
    expect(orders.status).toBe(200);
    expectSchema(orders, orderPageSchema);
    expect(orders.body.total).toBe(0);
  });

  for (const { action, send } of [
    { action: 'pay', send: (client: OrdersClient, id: string) => client.payOrder(id, withoutToken) },
    { action: 'cancel', send: (client: OrdersClient, id: string) => client.cancelOrder(id, withoutToken) },
  ]) {
    test(`POST /orders/:id/${action} não muda o status`, async ({ ordersClient, createOrder }) => {
      const order = await createOrder();

      const response = await send(ordersClient, order.id);

      expectUnauthorized(response, 'MISSING_TOKEN');
      const found = await ordersClient.getOrder(order.id);
      expect(found.body).toEqual(order);
    });
  }
});

test.describe('Autenticação: rotas públicas', { tag: '@regression' }, () => {
  test('GET /health responde sem token nos dois serviços', async ({ usersClient, ordersClient }) => {
    const users = await usersClient.health(withoutToken);
    expect(users.status).toBe(200);
    expect(users.body).toEqual({ status: 'ok', service: 'users' });

    const orders = await ordersClient.health(withoutToken);
    expect(orders.status).toBe(200);
    expect(orders.body).toEqual({ status: 'ok', service: 'orders' });
  });
});
