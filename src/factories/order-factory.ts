import type { CreateOrderInput, OrderItem } from '../clients/types';
import { uniqueId } from './unique';

/** Item válido com SKU único. Quantidade e preço fixos deixam o total previsível. */
export function buildOrderItem(overrides: Partial<OrderItem> = {}): OrderItem {
  return {
    sku: uniqueId('SKU'),
    qty: 1,
    unitPrice: 10,
    ...overrides,
  };
}

/** Pedido válido para o usuário informado. Sem itens explícitos, usa um item padrão. */
export function buildOrder(userId: string, items: OrderItem[] = [buildOrderItem()]): CreateOrderInput {
  return { userId, items };
}
