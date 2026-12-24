import { AuthClient, type TokenRequest } from '../../src/clients';
import { env } from '../../src/config/env';
import { buildTokenRequest, uniqueId } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, orderPageSchema, tokenSchema, userPageSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

test.describe('Autenticação: emissão de token', { tag: '@regression' }, () => {
  const issuers = [
    { name: 'users-service', url: env.usersUrl, tag: ['@smoke'] },
    { name: 'orders-service', url: env.ordersUrl, tag: [] },
  ];

  for (const { name, url, tag } of issuers) {
    test(`token emitido pelo ${name} é aceito pelos dois serviços`, { tag }, async ({ request, usersClient, ordersClient }) => {
      const issued = await new AuthClient(request, url).issueToken(buildTokenRequest());

      expect(issued.status).toBe(200);
      expectSchema(issued, tokenSchema);
      expect(issued.headers['content-type']).toContain('application/json');
      expect(issued.headers['x-request-id']).toBeTruthy();
      expect(issued.body.expiresIn).toBeGreaterThan(0);

      const token = issued.body.accessToken;
      const users = await usersClient.listUsers({ limit: 1 }, { token });
      expect(users.status).toBe(200);
      expectSchema(users, userPageSchema);

      const orders = await ordersClient.listOrders({ limit: 1 }, { token });
      expect(orders.status).toBe(200);
      expectSchema(orders, orderPageSchema);
    });
  }

  for (const { ttlSeconds, expiresIn } of [
    { ttlSeconds: 120, expiresIn: 120 },
    { ttlSeconds: -60, expiresIn: 0 },
  ]) {
    test(`ttlSeconds ${ttlSeconds} devolve expiresIn ${expiresIn}`, async ({ authClient }) => {
      const response = await authClient.issueToken(buildTokenRequest({ ttlSeconds }));

      expect(response.status).toBe(200);
      expectSchema(response, tokenSchema);
      expect(response.body.expiresIn).toBe(expiresIn);
    });
  }
});

test.describe('Autenticação: credenciais inválidas', { tag: '@regression' }, () => {
  test('clientId errado e clientSecret errado recebem a mesma recusa', async ({ authClient }) => {
    const wrongId = await authClient.issueToken(buildTokenRequest({ clientId: uniqueId('cliente') }));
    const wrongSecret = await authClient.issueToken(buildTokenRequest({ clientSecret: uniqueId('segredo') }));

    for (const response of [wrongId, wrongSecret]) {
      expect(response.status).toBe(401);
      expectSchema(response, errorSchema);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.headers['x-request-id']).toBeTruthy();
      expect(response.error?.code).toBe('INVALID_CREDENTIALS');
    }
    // Qualquer diferença permitiria descobrir quais clientId existem.
    expect(wrongSecret.rawBody).toBe(wrongId.rawBody);
  });
});

interface InvalidRequestCase {
  readonly title: string;
  readonly payload: unknown;
  /** Campo que deve aparecer em `error.details`. */
  readonly field: string;
  readonly message: string;
}

const { clientId, clientSecret } = buildTokenRequest();

// Fora do campo em teste, as credenciais são válidas: só a validação pode causar a recusa.
const invalidRequests: readonly InvalidRequestCase[] = [
  { title: 'clientId ausente', payload: { clientSecret }, field: 'clientId', message: 'campo obrigatório' },
  { title: 'clientSecret ausente', payload: { clientId }, field: 'clientSecret', message: 'campo obrigatório' },
  { title: 'clientId vazio', payload: { clientId: '   ', clientSecret }, field: 'clientId', message: 'não pode ser vazio' },
  { title: 'clientSecret numérico', payload: { clientId, clientSecret: 123 }, field: 'clientSecret', message: 'deve ser uma string' },
  { title: 'ttlSeconds decimal', payload: { clientId, clientSecret, ttlSeconds: 1.5 }, field: 'ttlSeconds', message: 'deve ser um número inteiro' },
  { title: 'ttlSeconds acima de 24 horas', payload: { clientId, clientSecret, ttlSeconds: 86_401 }, field: 'ttlSeconds', message: 'deve estar entre -86400 e 86400' },
  { title: 'campo desconhecido', payload: { clientId, clientSecret, scope: 'admin' }, field: 'scope', message: 'campo não permitido' },
  { title: 'corpo que é array em vez de objeto', payload: [], field: 'body', message: 'deve ser um objeto JSON' },
];

test.describe('Autenticação: validação do pedido de token', { tag: '@regression' }, () => {
  for (const { title, payload, field, message } of invalidRequests) {
    test(`rejeita ${title}`, async ({ authClient }) => {
      const response = await authClient.issueToken(payload as TokenRequest);

      expect(response.status).toBe(400);
      expectSchema(response, errorSchema);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.details).toEqual([{ field, message }]);
    });
  }
});
