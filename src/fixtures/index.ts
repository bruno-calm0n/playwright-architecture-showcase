/**
 * Fixtures da suíte. Os specs importam `test` e `expect` daqui, e não de `@playwright/test`.
 *
 * - `accessToken`: emitido uma vez por worker e reaproveitado pelos testes daquele worker.
 * - `authClient`, `usersClient`, `ordersClient`: clients prontos, já autenticados.
 * - `createUser`: cria usuários e remove todos ao final do teste, mesmo se ele falhar.
 * - `createOrder`: cria um pedido para um usuário novo. O usuário é removido ao final;
 *   o pedido permanece, porque a API não oferece remoção de pedidos.
 */
import { test as base, expect } from '@playwright/test';
import { AuthClient, OrdersClient, UsersClient, type Order, type OrderItem, type User } from '../clients';
import { env } from '../config/env';
import { buildOrder, buildUser, type BuildUserOptions } from '../factories';

export type CreateUser = (options?: BuildUserOptions) => Promise<User>;
export type CreateOrder = (items?: OrderItem[]) => Promise<Order>;

interface WorkerFixtures {
  accessToken: string;
}

interface TestFixtures {
  authClient: AuthClient;
  usersClient: UsersClient;
  ordersClient: OrdersClient;
  createUser: CreateUser;
  createOrder: CreateOrder;
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  accessToken: [
    async ({ playwright }, use) => {
      const request = await playwright.request.newContext();
      try {
        const response = await new AuthClient(request, env.usersUrl).issueToken({
          clientId: env.clientId,
          clientSecret: env.clientSecret,
        });
        if (response.status !== 200 || !response.body?.accessToken) {
          throw new Error(
            `Não foi possível obter token em ${response.url}: status ${response.status}, corpo ${response.rawBody}`,
          );
        }
        await use(response.body.accessToken);
      } finally {
        await request.dispose();
      }
    },
    { scope: 'worker' },
  ],

  authClient: async ({ request }, use) => {
    await use(new AuthClient(request, env.usersUrl));
  },

  usersClient: async ({ request, accessToken }, use) => {
    await use(new UsersClient(request, env.usersUrl, accessToken));
  },

  ordersClient: async ({ request, accessToken }, use) => {
    await use(new OrdersClient(request, env.ordersUrl, accessToken));
  },

  createUser: async ({ usersClient }, use) => {
    const createdIds: string[] = [];

    await use(async (options) => {
      const response = await usersClient.createUser(buildUser(options));
      if (response.status !== 201) {
        throw new Error(`Falha ao criar usuário de teste: status ${response.status}, corpo ${response.rawBody}`);
      }
      createdIds.push(response.body.id);
      return response.body;
    });

    // Limpeza: 404 é aceito porque o próprio teste pode ter removido o usuário.
    const failures: string[] = [];
    for (const id of createdIds) {
      const response = await usersClient.deleteUser(id);
      if (response.status !== 204 && response.status !== 404) {
        failures.push(`${id}: status ${response.status}`);
      }
    }
    if (failures.length > 0) {
      throw new Error(`Falha na limpeza de usuários de teste: ${failures.join(', ')}`);
    }
  },

  createOrder: async ({ ordersClient, createUser }, use) => {
    await use(async (items) => {
      const user = await createUser();
      const response = await ordersClient.createOrder(buildOrder(user.id, items));
      if (response.status !== 201) {
        throw new Error(`Falha ao criar pedido de teste: status ${response.status}, corpo ${response.rawBody}`);
      }
      return response.body;
    });
  },
});

export { expect };
