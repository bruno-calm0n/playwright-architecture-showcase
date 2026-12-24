import { randomUUID } from 'node:crypto';
import { buildOrder, buildOrderItem, uniqueIdempotencyKey } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

const REPLAY_HEADER = 'idempotent-replayed';

test.describe('Pedidos: idempotência', { tag: '@regression' }, () => {
  test('repetir chave e corpo devolve o mesmo pedido como replay', { tag: '@smoke' }, async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const input = buildOrder(user.id);
    const idempotencyKey = uniqueIdempotencyKey();

    const first = await ordersClient.createOrder(input, { idempotencyKey });
    const second = await ordersClient.createOrder(input, { idempotencyKey });

    expect(first.status).toBe(201);
    expectSchema(first, orderSchema);
    expect(first.headers[REPLAY_HEADER]).toBe('false');
    expect(second.status).toBe(200);
    expectSchema(second, orderSchema);
    expect(second.headers[REPLAY_HEADER]).toBe('true');
    expect(second.headers['location']).toBe(first.headers['location']);
    expect(second.body).toEqual(first.body);

    const orders = await ordersClient.listOrders({ userId: user.id });
    expectSchema(orders, orderPageSchema);
    expect(orders.body.total).toBe(1);
  });

  test('a ordem dos campos do JSON não muda a identidade do corpo', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const item = buildOrderItem();
    const idempotencyKey = uniqueIdempotencyKey();

    const first = await ordersClient.createOrder({ userId: user.id, items: [item] }, { idempotencyKey });
    const reordered = { items: [{ unitPrice: item.unitPrice, qty: item.qty, sku: item.sku }], userId: user.id };
    const second = await ordersClient.createOrder(reordered, { idempotencyKey });

    expect(second.status).toBe(200);
    expectSchema(second, orderSchema);
    expect(second.body.id).toBe(first.body.id);
  });

  test('mesma chave com corpo diferente devolve 422 sem criar pedido', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const idempotencyKey = uniqueIdempotencyKey();
    const first = await ordersClient.createOrder(buildOrder(user.id), { idempotencyKey });
    expect(first.status).toBe(201);
    expectSchema(first, orderSchema);

    const response = await ordersClient.createOrder(buildOrder(user.id), { idempotencyKey });

    expect(response.status).toBe(422);
    expectSchema(response, errorSchema);
    expect(response.error?.code).toBe('IDEMPOTENCY_KEY_REUSED');
    const orders = await ordersClient.listOrders({ userId: user.id });
    expectSchema(orders, orderPageSchema);
    expect(orders.body.data).toEqual([first.body]);
  });

  test('chaves diferentes com o mesmo corpo criam pedidos distintos', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const input = buildOrder(user.id);

    const first = await ordersClient.createOrder(input, { idempotencyKey: uniqueIdempotencyKey() });
    const second = await ordersClient.createOrder(input, { idempotencyKey: uniqueIdempotencyKey() });

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).not.toBe(first.body.id);
  });

  test('sem chave, repetir o corpo cria outro pedido', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const input = buildOrder(user.id);

    const first = await ordersClient.createOrder(input);
    const second = await ordersClient.createOrder(input);

    expect([first.status, second.status]).toEqual([201, 201]);
    expect(second.body.id).not.toBe(first.body.id);
  });

  test('requisições simultâneas com a mesma chave criam um único pedido', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const input = buildOrder(user.id);
    const idempotencyKey = uniqueIdempotencyKey();

    const responses = await Promise.all(
      Array.from({ length: 5 }, () => ordersClient.createOrder(input, { idempotencyKey })),
    );

    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 200, 200, 201]);
    expect(new Set(responses.map((response) => response.body.id)).size).toBe(1);
    const orders = await ordersClient.listOrders({ userId: user.id });
    expectSchema(orders, orderPageSchema);
    expect(orders.body.total).toBe(1);
  });

  test('uma falha libera a chave para nova tentativa', async ({ ordersClient, createUser }) => {
    const idempotencyKey = uniqueIdempotencyKey();
    const failed = await ordersClient.createOrder(buildOrder(randomUUID()), { idempotencyKey });
    expect(failed.status).toBe(422);
    expectSchema(failed, errorSchema);
    expect(failed.error?.code).toBe('USER_NOT_FOUND');
    const user = await createUser();

    // Corpo diferente: só é aceito se a tentativa que falhou não ficou registrada.
    const retried = await ordersClient.createOrder(buildOrder(user.id), { idempotencyKey });

    expect(retried.status).toBe(201);
    expectSchema(retried, orderSchema);
    expect(retried.headers[REPLAY_HEADER]).toBe('false');
  });

  test('aceita chave com o tamanho máximo de 255 caracteres', async ({ ordersClient, createUser }) => {
    const user = await createUser();
    const idempotencyKey = uniqueIdempotencyKey().padEnd(255, 'x');

    const response = await ordersClient.createOrder(buildOrder(user.id), { idempotencyKey });

    expect(response.status).toBe(201);
    expectSchema(response, orderSchema);
  });

  test('rejeita chave acima de 255 caracteres', async ({ ordersClient }) => {
    const userId = randomUUID();

    const response = await ordersClient.createOrder(buildOrder(userId), { idempotencyKey: 'x'.repeat(256) });

    expect(response.status).toBe(400);
    expectSchema(response, errorSchema);
    expect(response.error?.code).toBe('VALIDATION_ERROR');
    expect(response.error?.details).toEqual([
      { field: 'Idempotency-Key', message: 'deve ter entre 1 e 255 caracteres' },
    ]);
  });
});
