import { buildOrder } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

// O orders-service espera 2000 ms pelo users-service (padrão de UPSTREAM_TIMEOUT_MS).
// As duas latências ficam longe desse limite, para uma máquina lenta não mudar o resultado.
const LATENCY_ABOVE_TIMEOUT_MS = 6000;
const LATENCY_BELOW_TIMEOUT_MS = 500;

test.describe('Resiliência: users-service lento', { tag: '@regression' }, () => {
  test('latência acima do limite devolve 504 UPSTREAM_TIMEOUT sem criar pedido', async ({ ordersClient, createUser, injectFault }) => {
    const user = await createUser();
    await injectFault({ userId: user.id, latencyMs: LATENCY_ABOVE_TIMEOUT_MS });

    const response = await ordersClient.createOrder(buildOrder(user.id));

    expect(response.status).toBe(504);
    expectSchema(response, errorSchema);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.error).toEqual({
      code: 'UPSTREAM_TIMEOUT',
      message: 'O users-service não respondeu a tempo',
    });
    // Desistiu da espera por conta própria, em vez de aguardar o upstream responder.
    expect(response.durationMs).toBeLessThan(LATENCY_ABOVE_TIMEOUT_MS);

    const orders = await ordersClient.listOrders({ userId: user.id });
    expectSchema(orders, orderPageSchema);
    expect(orders.body.total).toBe(0);
  });

  test('latência abaixo do limite ainda cria o pedido', async ({ ordersClient, createUser, injectFault }) => {
    const user = await createUser();
    await injectFault({ userId: user.id, latencyMs: LATENCY_BELOW_TIMEOUT_MS });

    const response = await ordersClient.createOrder(buildOrder(user.id));

    expect(response.status).toBe(201);
    expectSchema(response, orderSchema);
    expect(response.headers['location']).toBe(`/orders/${response.body.id}`);
    expect(response.body).toMatchObject({ userId: user.id, status: 'created' });
    // Prova que a latência foi aplicada. A folga cobre a imprecisão dos timers.
    expect(response.durationMs).toBeGreaterThan(LATENCY_BELOW_TIMEOUT_MS - 50);
  });
});

test.describe('Resiliência: users-service com erro', { tag: '@regression' }, () => {
  // 504 do upstream também vira 503: só o limite do próprio orders-service gera UPSTREAM_TIMEOUT.
  for (const status of [500, 503, 504]) {
    test(`status ${status} do upstream devolve 503 UPSTREAM_UNAVAILABLE sem criar pedido`, async ({ ordersClient, createUser, injectFault }) => {
      const user = await createUser();
      await injectFault({ userId: user.id, status });

      const response = await ordersClient.createOrder(buildOrder(user.id));

      expect(response.status).toBe(503);
      expectSchema(response, errorSchema);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.error).toEqual({
        code: 'UPSTREAM_UNAVAILABLE',
        message: `O users-service está indisponível: status ${status}`,
      });

      const orders = await ordersClient.listOrders({ userId: user.id });
      expectSchema(orders, orderPageSchema);
      expect(orders.body.total).toBe(0);
    });
  }

  test('falha em um usuário não afeta o pedido simultâneo de outro', async ({ ordersClient, createUser, injectFault }) => {
    const affected = await createUser();
    const healthy = await createUser();
    await injectFault({ userId: affected.id, status: 503 });

    const [refused, accepted] = await Promise.all([
      ordersClient.createOrder(buildOrder(affected.id)),
      ordersClient.createOrder(buildOrder(healthy.id)),
    ]);

    expect(refused.status).toBe(503);
    expectSchema(refused, errorSchema);
    expect(refused.error?.code).toBe('UPSTREAM_UNAVAILABLE');
    expect(accepted.status).toBe(201);
    expectSchema(accepted, orderSchema);
    expect(accepted.body.userId).toBe(healthy.id);
  });
});
