import { expect, test } from '../../src/fixtures';
import { healthSchema } from '../../src/schemas';
import { expectCommonHeaders, expectSchema } from '../../src/support';

test.describe('Observabilidade: health', { tag: '@regression' }, () => {
  test('users-service responde ok sem token', { tag: '@smoke' }, async ({ usersClient }) => {
    const response = await usersClient.health({ token: null });

    expect(response.status).toBe(200);
    expectSchema(response, healthSchema);
    expectCommonHeaders(response);
    expect(response.body).toEqual({ status: 'ok', service: 'users' });
  });

  test('orders-service responde ok sem token', { tag: '@smoke' }, async ({ ordersClient }) => {
    const response = await ordersClient.health({ token: null });

    expect(response.status).toBe(200);
    expectSchema(response, healthSchema);
    expectCommonHeaders(response);
    expect(response.body).toEqual({ status: 'ok', service: 'orders' });
  });
});
