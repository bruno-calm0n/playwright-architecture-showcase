import { buildOrder, uniqueIdempotencyKey } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

const REPLAY_HEADER = 'idempotent-replayed';

test.describe('Resiliência: recuperação', { tag: '@regression' }, () => {
  test('volta a aceitar pedidos assim que o users-service se recupera', async ({ usersClient, ordersClient, createUser, injectFault }) => {
    const user = await createUser();
    await injectFault({ userId: user.id, status: 500 });
    const failed = await ordersClient.createOrder(buildOrder(user.id));
    expect(failed.status).toBe(503);
    expectSchema(failed, errorSchema);
    const cleared = await usersClient.clearFault(user.id);
    expect(cleared.status).toBe(204);

    const recovered = await ordersClient.createOrder(buildOrder(user.id));

    expect(recovered.status).toBe(201);
    expectSchema(recovered, orderSchema);
    expect(recovered.headers['location']).toBe(`/orders/${recovered.body.id}`);
    expect(recovered.body).toMatchObject({ userId: user.id, status: 'created' });
  });

  const failures = [
    { title: 'timeout', fault: { latencyMs: 6000 }, status: 504, code: 'UPSTREAM_TIMEOUT' },
    { title: 'erro 5xx', fault: { status: 503 }, status: 503, code: 'UPSTREAM_UNAVAILABLE' },
  ] as const;

  for (const { title, fault, status, code } of failures) {
    test(`após ${title}, repetir com a mesma Idempotency-Key cria um único pedido`, async ({ usersClient, ordersClient, createUser, injectFault }) => {
      const user = await createUser();
      const input = buildOrder(user.id);
      const idempotencyKey = uniqueIdempotencyKey();
      await injectFault({ userId: user.id, ...fault });
      const failed = await ordersClient.createOrder(input, { idempotencyKey });
      expect(failed.status).toBe(status);
      expectSchema(failed, errorSchema);
      expect(failed.error?.code).toBe(code);
      const cleared = await usersClient.clearFault(user.id);
      expect(cleared.status).toBe(204);

      const retried = await ordersClient.createOrder(input, { idempotencyKey });
      const replayed = await ordersClient.createOrder(input, { idempotencyKey });

      // A falha não ficou guardada na chave: a nova tentativa cria o pedido de verdade.
      expect(retried.status).toBe(201);
      expectSchema(retried, orderSchema);
      expect(retried.headers[REPLAY_HEADER]).toBe('false');
      expect(replayed.status).toBe(200);
      expectSchema(replayed, orderSchema);
      expect(replayed.headers[REPLAY_HEADER]).toBe('true');
      expect(replayed.body).toEqual(retried.body);

      const orders = await ordersClient.listOrders({ userId: user.id });
      expectSchema(orders, orderPageSchema);
      expect(orders.body.data).toEqual([retried.body]);
    });
  }
});
