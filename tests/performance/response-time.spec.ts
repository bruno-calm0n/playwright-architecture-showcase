import { buildOrder, buildUser } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { budgets, collectSamples, expectWithinBudget } from '../../src/support';

test.describe('Desempenho: users-service', { tag: '@regression' }, () => {
  test('consulta por id responde dentro do orçamento', async ({ usersClient, createUser }) => {
    const user = await createUser();

    const samples = await collectSamples(async () => {
      const response = await usersClient.getUser(user.id);
      expect(response.status).toBe(200);
      return response;
    });

    expectWithinBudget(samples, budgets.read);
  });

  test('listagem com filtro responde dentro do orçamento', async ({ usersClient, createUser }) => {
    const user = await createUser();

    const samples = await collectSamples(async () => {
      const response = await usersClient.listUsers({ q: user.email });
      expect(response.status).toBe(200);
      expect(response.body.total).toBe(1);
      return response;
    });

    expectWithinBudget(samples, budgets.read);
  });

  test('cadastro responde dentro do orçamento', async ({ usersClient }) => {
    const samples = await collectSamples(async () => {
      const response = await usersClient.createUser(buildUser());
      expect(response.status).toBe(201);
      // A remoção não entra na medida: cada resposta traz só a própria duração.
      await usersClient.deleteUser(response.body.id);
      return response;
    });

    expectWithinBudget(samples, budgets.write);
  });
});

test.describe('Desempenho: orders-service', { tag: '@regression' }, () => {
  test('consulta por id responde dentro do orçamento', async ({ ordersClient, createOrder }) => {
    const order = await createOrder();

    const samples = await collectSamples(async () => {
      const response = await ordersClient.getOrder(order.id);
      expect(response.status).toBe(200);
      return response;
    });

    expectWithinBudget(samples, budgets.read);
  });

  test('listagem por usuário responde dentro do orçamento', async ({ ordersClient, createOrder }) => {
    const order = await createOrder();

    const samples = await collectSamples(async () => {
      const response = await ordersClient.listOrders({ userId: order.userId });
      expect(response.status).toBe(200);
      expect(response.body.total).toBe(1);
      return response;
    });

    expectWithinBudget(samples, budgets.read);
  });

  test('criação, que consulta o users-service, responde dentro do orçamento', async ({ ordersClient, createUser }) => {
    const user = await createUser();

    const samples = await collectSamples(async () => {
      const response = await ordersClient.createOrder(buildOrder(user.id));
      expect(response.status).toBe(201);
      return response;
    });

    expectWithinBudget(samples, budgets.crossService);
  });
});
