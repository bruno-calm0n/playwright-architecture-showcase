import { randomUUID } from 'node:crypto';
import type { ApiResponse, Order, OrdersClient } from '../../src/clients';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

type Action = 'pay' | 'cancel';

const STATUS_AFTER = { pay: 'paid', cancel: 'cancelled' } as const;

function apply(client: OrdersClient, action: Action, id: string): Promise<ApiResponse<Order>> {
  return action === 'pay' ? client.payOrder(id) : client.cancelOrder(id);
}

test.describe('Pedidos: ciclo de vida', { tag: '@regression' }, () => {
  for (const action of ['pay', 'cancel'] as const) {
    const target = STATUS_AFTER[action];

    test(`${action} muda o pedido de created para ${target}`, { tag: '@smoke' }, async ({ ordersClient, createOrder }) => {
      const order = await createOrder();

      const response = await apply(ordersClient, action, order.id);

      expect(response.status).toBe(200);
      expectSchema(response, orderSchema);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.body).toEqual({ ...order, status: target, updatedAt: expect.any(String) });
      expect(Date.parse(response.body.updatedAt)).toBeGreaterThanOrEqual(Date.parse(order.updatedAt));

      const found = await ordersClient.getOrder(order.id);
      expect(found.body).toEqual(response.body);
    });
  }
});

test.describe('Pedidos: transições inválidas', { tag: '@regression' }, () => {
  const invalidTransitions: ReadonlyArray<{ first: Action; second: Action }> = [
    { first: 'pay', second: 'pay' },
    { first: 'pay', second: 'cancel' },
    { first: 'cancel', second: 'cancel' },
    { first: 'cancel', second: 'pay' },
  ];

  for (const { first, second } of invalidTransitions) {
    const from = STATUS_AFTER[first];
    const to = STATUS_AFTER[second];

    test(`rejeita ${from} -> ${to} com 409 e mantém o estado`, async ({ ordersClient, createOrder }) => {
      const order = await createOrder();
      const applied = await apply(ordersClient, first, order.id);
      expect(applied.status).toBe(200);
      expectSchema(applied, orderSchema);

      const response = await apply(ordersClient, second, order.id);

      expect(response.status).toBe(409);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('INVALID_TRANSITION');
      expect(response.error?.details).toEqual([
        { field: 'status', message: `transição ${from} -> ${to} não permitida` },
      ]);

      const found = await ordersClient.getOrder(order.id);
      expect(found.body).toEqual(applied.body);
    });
  }

  test('pagamentos simultâneos: só um é aceito', async ({ ordersClient, createOrder }) => {
    const order = await createOrder();

    const responses = await Promise.all([ordersClient.payOrder(order.id), ordersClient.payOrder(order.id)]);

    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const found = await ordersClient.getOrder(order.id);
    expect(found.body.status).toBe('paid');
  });
});

test.describe('Pedidos: pedido inexistente', { tag: '@regression' }, () => {
  const operations = [
    { title: 'GET', run: (client: OrdersClient, id: string) => client.getOrder(id) },
    { title: 'pay', run: (client: OrdersClient, id: string) => client.payOrder(id) },
    { title: 'cancel', run: (client: OrdersClient, id: string) => client.cancelOrder(id) },
  ];

  for (const { title, run } of operations) {
    test(`${title} devolve 404 ORDER_NOT_FOUND`, async ({ ordersClient }) => {
      const id = randomUUID();

      const response = await run(ordersClient, id);

      expect(response.status).toBe(404);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('ORDER_NOT_FOUND');
      expect(response.error?.message).toContain(id);
      expect(response.headers['x-request-id']).toBeTruthy();
    });
  }
});
