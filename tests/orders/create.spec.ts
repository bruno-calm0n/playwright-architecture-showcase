import { randomUUID } from 'node:crypto';
import type { OrderItem } from '../../src/clients';
import { buildOrder, buildOrderItem, uniqueId } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

interface TotalCase {
  readonly title: string;
  readonly items: ReadonlyArray<Pick<OrderItem, 'qty' | 'unitPrice'>>;
  readonly total: number;
}

const totalCases: readonly TotalCase[] = [
  { title: 'um item com várias unidades', items: [{ qty: 3, unitPrice: 10 }], total: 30 },
  {
    title: 'vários itens',
    items: [
      { qty: 2, unitPrice: 15.5 },
      { qty: 1, unitPrice: 4.25 },
    ],
    total: 35.25,
  },
  {
    title: 'centavos sem erro de ponto flutuante (0,1 + 0,2)',
    items: [
      { qty: 1, unitPrice: 0.1 },
      { qty: 1, unitPrice: 0.2 },
    ],
    total: 0.3,
  },
  { title: 'preço com centavos multiplicado', items: [{ qty: 3, unitPrice: 19.99 }], total: 59.97 },
  { title: 'item de preço zero', items: [{ qty: 5, unitPrice: 0 }], total: 0 },
  { title: 'quantidade e preço máximos', items: [{ qty: 1000, unitPrice: 1_000_000 }], total: 1_000_000_000 },
];

test.describe('Pedidos: criação', { tag: '@regression' }, () => {
  test('cria pedido com status created e devolve o recurso completo', { tag: '@smoke' }, async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const items = [buildOrderItem({ qty: 2, unitPrice: 12.5 })];

    const response = await ordersClient.createOrder(buildOrder(user.id, items));

    expect(response.status).toBe(201);
    expectSchema(response, orderSchema);
    expect(response.headers['location']).toBe(`/orders/${response.body.id}`);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['idempotent-replayed']).toBeUndefined();
    expect(response.body).toMatchObject({ userId: user.id, items, total: 25, status: 'created' });
    expect(response.body.updatedAt).toBe(response.body.createdAt);

    const found = await ordersClient.getOrder(response.body.id);
    expect(found.status).toBe(200);
    expectSchema(found, orderSchema);
    expect(found.body).toEqual(response.body);
  });

  test('devolve o mesmo x-request-id enviado pelo cliente', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const requestId = uniqueId('req');

    const response = await ordersClient.createOrder(buildOrder(user.id), {
      headers: { 'x-request-id': requestId },
    });

    expect(response.status).toBe(201);
    expectSchema(response, orderSchema);
    expect(response.headers['x-request-id']).toBe(requestId);
  });

  for (const { title, items, total } of totalCases) {
    test(`calcula o total: ${title}`, async ({ createOrder }) => {
      const order = await createOrder(items.map((item) => buildOrderItem(item)));

      expect(order.total).toBe(total);
    });
  }

  test('aceita o máximo de 50 itens', async ({ createOrder }) => {
    const items = Array.from({ length: 50 }, () => buildOrderItem({ qty: 1, unitPrice: 2 }));

    const order = await createOrder(items);

    expect(order.items).toEqual(items);
    expect(order.total).toBe(100);
  });

  test('rejeita usuário inexistente (422 USER_NOT_FOUND) sem criar pedido', { tag: '@smoke' }, async ({ ordersClient }) => {
    const userId = randomUUID();

    const response = await ordersClient.createOrder(buildOrder(userId));

    expect(response.status).toBe(422);
    expectSchema(response, errorSchema);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.error?.code).toBe('USER_NOT_FOUND');
    expect(response.error?.message).toContain(userId);
    expect(response.error?.details).toEqual([{ field: 'userId', message: 'usuário não encontrado' }]);

    const orders = await ordersClient.listOrders({ userId });
    expectSchema(orders, orderPageSchema);
    expect(orders.body.total).toBe(0);
  });
});
