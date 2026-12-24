import { randomUUID } from 'node:crypto';
import { env } from '../../src/config/env';
import { buildOrder, uniqueId } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { orderSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

test.describe('Integração: propagação para o users-service', { tag: '@regression' }, () => {
  test.skip(env.skipServices, 'Sobe um orders-service local com um stub do users-service; não se aplica a ambiente externo');

  test('repassa o x-request-id e o token recebidos do cliente', async ({ isolatedOrders, accessToken }) => {
    const { client, upstreamRequests } = isolatedOrders;
    const userId = randomUUID();
    const requestId = uniqueId('req');

    const response = await client.createOrder(buildOrder(userId), { headers: { 'x-request-id': requestId } });

    expect(response.status).toBe(201);
    expectSchema(response, orderSchema);
    expect(response.headers['x-request-id']).toBe(requestId);
    expect(upstreamRequests).toEqual([
      {
        method: 'GET',
        path: `/users/${userId}`,
        headers: expect.objectContaining({
          'x-request-id': requestId,
          authorization: `Bearer ${accessToken}`,
        }),
      },
    ]);
  });

  test('sem x-request-id do cliente, repassa o mesmo id gerado que devolve na resposta', async ({ isolatedOrders }) => {
    const { client, upstreamRequests } = isolatedOrders;

    const response = await client.createOrder(buildOrder(randomUUID()));

    expect(response.status).toBe(201);
    expectSchema(response, orderSchema);
    const generatedId = response.headers['x-request-id'];
    expect(generatedId).toBeTruthy();
    expect(upstreamRequests.map(({ headers }) => headers['x-request-id'])).toEqual([generatedId]);
  });
});
