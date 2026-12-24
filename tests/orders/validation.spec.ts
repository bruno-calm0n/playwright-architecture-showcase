import type { CreateOrderInput } from '../../src/clients';
import { buildOrderItem, uniqueId } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

interface InvalidCase {
  readonly title: string;
  /** Monta o corpo a partir de um `userId` exclusivo do teste. */
  readonly payload: (userId: string) => unknown;
  /** Campo que deve aparecer em `error.details`. */
  readonly field: string;
  readonly message: string;
}

/** Corpo com um único item, válido exceto pelo que for sobrescrito. `undefined` remove o campo. */
const withItem = (overrides: Record<string, unknown>) => (userId: string) => ({
  userId,
  items: [{ ...buildOrderItem(), ...overrides }],
});

const REQUIRED = 'campo obrigatório';
const ITEM_COUNT = 'deve ter entre 1 e 50 itens';
const QTY_RANGE = 'deve estar entre 1 e 1000';
const PRICE_RANGE = 'deve estar entre 0 e 1000000';

const invalidCases: readonly InvalidCase[] = [
  { title: 'userId ausente', payload: () => ({ items: [buildOrderItem()] }), field: 'userId', message: REQUIRED },
  { title: 'userId vazio', payload: () => ({ userId: '  ', items: [buildOrderItem()] }), field: 'userId', message: 'não pode ser vazio' },
  { title: 'userId numérico', payload: () => ({ userId: 10, items: [buildOrderItem()] }), field: 'userId', message: 'deve ser uma string' },
  { title: 'userId acima de 64 caracteres', payload: () => ({ userId: 'a'.repeat(65), items: [buildOrderItem()] }), field: 'userId', message: 'deve ter no máximo 64 caracteres' },
  { title: 'items ausente', payload: (userId) => ({ userId }), field: 'items', message: REQUIRED },
  { title: 'items que não é lista', payload: (userId) => ({ userId, items: buildOrderItem() }), field: 'items', message: 'deve ser uma lista' },
  { title: 'items vazio', payload: (userId) => ({ userId, items: [] }), field: 'items', message: ITEM_COUNT },
  { title: 'items com mais de 50 itens', payload: (userId) => ({ userId, items: Array.from({ length: 51 }, () => buildOrderItem()) }), field: 'items', message: ITEM_COUNT },
  { title: 'item que não é objeto', payload: (userId) => ({ userId, items: ['sku'] }), field: 'items[0]', message: 'deve ser um objeto' },
  { title: 'sku ausente', payload: withItem({ sku: undefined }), field: 'items[0].sku', message: REQUIRED },
  { title: 'sku vazio', payload: withItem({ sku: '' }), field: 'items[0].sku', message: 'não pode ser vazio' },
  { title: 'sku acima de 64 caracteres', payload: withItem({ sku: 'a'.repeat(65) }), field: 'items[0].sku', message: 'deve ter no máximo 64 caracteres' },
  { title: 'qty ausente', payload: withItem({ qty: undefined }), field: 'items[0].qty', message: REQUIRED },
  { title: 'qty zero', payload: withItem({ qty: 0 }), field: 'items[0].qty', message: QTY_RANGE },
  { title: 'qty negativa', payload: withItem({ qty: -1 }), field: 'items[0].qty', message: QTY_RANGE },
  { title: 'qty acima do máximo', payload: withItem({ qty: 1001 }), field: 'items[0].qty', message: QTY_RANGE },
  { title: 'qty fracionada', payload: withItem({ qty: 1.5 }), field: 'items[0].qty', message: 'deve ser um número inteiro' },
  { title: 'qty como texto', payload: withItem({ qty: '2' }), field: 'items[0].qty', message: 'deve ser um número inteiro' },
  { title: 'unitPrice ausente', payload: withItem({ unitPrice: undefined }), field: 'items[0].unitPrice', message: REQUIRED },
  { title: 'unitPrice como texto', payload: withItem({ unitPrice: '10' }), field: 'items[0].unitPrice', message: 'deve ser um número' },
  { title: 'unitPrice negativo', payload: withItem({ unitPrice: -0.01 }), field: 'items[0].unitPrice', message: PRICE_RANGE },
  { title: 'unitPrice acima do máximo', payload: withItem({ unitPrice: 1_000_000.01 }), field: 'items[0].unitPrice', message: PRICE_RANGE },
  { title: 'unitPrice com 3 casas decimais', payload: withItem({ unitPrice: 1.005 }), field: 'items[0].unitPrice', message: 'deve ter no máximo 2 casas decimais' },
  { title: 'campo desconhecido no item', payload: withItem({ discount: 5 }), field: 'items[0].discount', message: 'campo não permitido' },
  { title: 'total informado pelo cliente', payload: (userId) => ({ userId, items: [buildOrderItem()], total: 1 }), field: 'total', message: 'campo não permitido' },
  { title: 'status informado pelo cliente', payload: (userId) => ({ userId, items: [buildOrderItem()], status: 'paid' }), field: 'status', message: 'campo não permitido' },
];

// A validação acontece antes da consulta ao users-service, então não é preciso criar usuário.
test.describe('Pedidos: validação na criação', { tag: '@regression' }, () => {
  for (const { title, payload, field, message } of invalidCases) {
    test(`rejeita ${title}`, async ({ ordersClient }) => {
      const userId = uniqueId();

      const response = await ordersClient.createOrder(payload(userId) as CreateOrderInput);

      expect(response.status).toBe(400);
      expectSchema(response, errorSchema);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.details).toContainEqual({ field, message });

      const orders = await ordersClient.listOrders({ userId });
      expect(orders.body.total).toBe(0);
    });
  }

  test('aponta o índice do item inválido e acumula os erros', async ({ ordersClient }) => {
    const items = [buildOrderItem(), buildOrderItem({ qty: 0, unitPrice: -1 })];

    const response = await ordersClient.createOrder({ userId: uniqueId(), items });

    expect(response.status).toBe(400);
    expectSchema(response, errorSchema);
    expect(response.error?.details).toEqual([
      { field: 'items[1].qty', message: QTY_RANGE },
      { field: 'items[1].unitPrice', message: PRICE_RANGE },
    ]);
  });
});
