import { randomUUID } from 'node:crypto';
import { HttpError } from '../shared/errors';

export const ORDER_STATUSES = ['created', 'paid', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Transições válidas da máquina de estados. Estados finais não têm saída. */
const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  created: ['paid', 'cancelled'],
  paid: [],
  cancelled: [],
};

export interface OrderItem {
  readonly sku: string;
  readonly qty: number;
  readonly unitPrice: number;
}

export interface Order {
  readonly id: string;
  readonly userId: string;
  readonly items: readonly OrderItem[];
  readonly total: number;
  readonly status: OrderStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OrderFilter {
  readonly userId?: string;
  readonly status?: OrderStatus;
}

/** Soma em centavos para evitar erro de ponto flutuante (0.1 + 0.2). */
export function calculateTotal(items: readonly OrderItem[]): number {
  const cents = items.reduce((sum, item) => sum + Math.round(item.unitPrice * 100) * item.qty, 0);
  return cents / 100;
}

export class OrdersStore {
  private readonly orders = new Map<string, Order>();

  create(userId: string, items: readonly OrderItem[]): Order {
    const now = new Date().toISOString();
    const order: Order = {
      id: randomUUID(),
      userId,
      items,
      total: calculateTotal(items),
      status: 'created',
      createdAt: now,
      updatedAt: now,
    };
    this.orders.set(order.id, order);
    return order;
  }

  get(id: string): Order | undefined {
    return this.orders.get(id);
  }

  list(filter: OrderFilter): Order[] {
    return [...this.orders.values()].filter(
      (order) =>
        (!filter.userId || order.userId === filter.userId) && (!filter.status || order.status === filter.status),
    );
  }

  /** Aplica uma transição de estado ou lança 409 INVALID_TRANSITION. */
  transition(id: string, target: OrderStatus): Order | undefined {
    const current = this.orders.get(id);
    if (!current) return undefined;
    if (!TRANSITIONS[current.status].includes(target)) {
      throw new HttpError(
        409,
        'INVALID_TRANSITION',
        `Não é possível mudar o pedido de "${current.status}" para "${target}"`,
        [{ field: 'status', message: `transição ${current.status} -> ${target} não permitida` }],
      );
    }
    const updated: Order = { ...current, status: target, updatedAt: new Date().toISOString() };
    this.orders.set(id, updated);
    return updated;
  }
}
