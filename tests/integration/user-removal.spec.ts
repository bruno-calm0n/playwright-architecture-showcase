import { buildOrder } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

test.describe('Integração: usuário removido', { tag: '@regression' }, () => {
  test('recusa novo pedido depois que o usuário é removido', { tag: '@smoke' }, async ({ usersClient, ordersClient, createUser }) => {
    const user = await createUser();
    // Pedido aceito antes da remoção: prova que a recusa vem dela, e que nada ficou em cache.
    const accepted = await ordersClient.createOrder(buildOrder(user.id));
    expect(accepted.status).toBe(201);
    expectSchema(accepted, orderSchema);
    const removed = await usersClient.deleteUser(user.id);
    expect(removed.status).toBe(204);

    const refused = await ordersClient.createOrder(buildOrder(user.id));

    expect(refused.status).toBe(422);
    expectSchema(refused, errorSchema);
    expect(refused.headers['content-type']).toContain('application/json');
    expect(refused.error?.code).toBe('USER_NOT_FOUND');
    expect(refused.error?.message).toContain(user.id);
    expect(refused.error?.details).toEqual([{ field: 'userId', message: 'usuário não encontrado' }]);

    const orders = await ordersClient.listOrders({ userId: user.id });
    expectSchema(orders, orderPageSchema);
    expect(orders.body.data).toEqual([accepted.body]);
  });

  // Não há remoção em cascata: o pedido é um registro próprio do orders-service.
  test('mantém os pedidos existentes, que ainda podem ser pagos ou cancelados', async ({ usersClient, ordersClient, createUser }) => {
    const user = await createUser();
    const toPay = await ordersClient.createOrder(buildOrder(user.id));
    const toCancel = await ordersClient.createOrder(buildOrder(user.id));
    expect([toPay.status, toCancel.status]).toEqual([201, 201]);
    const removed = await usersClient.deleteUser(user.id);
    expect(removed.status).toBe(204);

    const found = await ordersClient.getOrder(toPay.body.id);
    expect(found.status).toBe(200);
    expectSchema(found, orderSchema);
    expect(found.headers['content-type']).toContain('application/json');
    expect(found.body).toEqual(toPay.body);

    const paid = await ordersClient.payOrder(toPay.body.id);
    expect(paid.status).toBe(200);
    expectSchema(paid, orderSchema);
    expect(paid.body).toMatchObject({ id: toPay.body.id, userId: user.id, status: 'paid' });

    const cancelled = await ordersClient.cancelOrder(toCancel.body.id);
    expect(cancelled.status).toBe(200);
    expectSchema(cancelled, orderSchema);
    expect(cancelled.body).toMatchObject({ id: toCancel.body.id, userId: user.id, status: 'cancelled' });
  });
});
