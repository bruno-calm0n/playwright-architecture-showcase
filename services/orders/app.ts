import type { Server } from 'node:http';
import { createAuthenticator, registerTokenRoute } from '../shared/auth';
import type { AuthConfig } from '../shared/config';
import { HttpError } from '../shared/errors';
import { createApp, json, Router, type RequestContext } from '../shared/http';
import { paginate, parsePagination } from '../shared/pagination';
import { isPlainObject, readEnum, readInteger, readString, requireObjectBody, Validator } from '../shared/validation';
import { fingerprint, IdempotencyStore, MAX_KEY_LENGTH } from './idempotency';
import { ORDER_STATUSES, OrdersStore, type OrderItem, type OrderStatus } from './store';
import { UsersGateway, type UsersGatewayConfig } from './users-gateway';

const MAX_ITEMS = 50;
const MAX_QTY = 1000;
const MAX_UNIT_PRICE = 1_000_000;
const REPLAY_HEADER = 'idempotent-replayed';

interface NewOrderInput {
  readonly userId: string;
  readonly items: readonly OrderItem[];
}

function hasAtMostTwoDecimals(value: number): boolean {
  const cents = value * 100;
  return Math.abs(cents - Math.round(cents)) < 1e-6;
}

function parseItem(v: Validator, raw: unknown, index: number): OrderItem | undefined {
  const prefix = `items[${index}].`;
  if (!isPlainObject(raw)) {
    v.add(`items[${index}]`, 'deve ser um objeto');
    return undefined;
  }
  v.rejectUnknownFields(raw, ['sku', 'qty', 'unitPrice'], prefix);
  const sku = readString(v, raw, 'sku', { required: true, maxLength: 64, path: `${prefix}sku` });
  const qty = readInteger(v, raw, 'qty', { required: true, min: 1, max: MAX_QTY, path: `${prefix}qty` });

  const price = raw.unitPrice;
  let unitPrice: number | undefined;
  if (price === undefined) {
    v.add(`${prefix}unitPrice`, 'campo obrigatório');
  } else if (typeof price !== 'number' || !Number.isFinite(price)) {
    v.add(`${prefix}unitPrice`, 'deve ser um número');
  } else if (price < 0 || price > MAX_UNIT_PRICE) {
    v.add(`${prefix}unitPrice`, `deve estar entre 0 e ${MAX_UNIT_PRICE}`);
  } else if (!hasAtMostTwoDecimals(price)) {
    v.add(`${prefix}unitPrice`, 'deve ter no máximo 2 casas decimais');
  } else {
    unitPrice = price;
  }

  if (sku === undefined || qty === undefined || unitPrice === undefined) return undefined;
  return { sku, qty, unitPrice };
}

function parseNewOrder(body: unknown): NewOrderInput {
  const input = requireObjectBody(body);
  const v = new Validator();
  v.rejectUnknownFields(input, ['userId', 'items']);
  const userId = readString(v, input, 'userId', { required: true, maxLength: 64 });

  const items: OrderItem[] = [];
  if (input.items === undefined) {
    v.add('items', 'campo obrigatório');
  } else if (!Array.isArray(input.items)) {
    v.add('items', 'deve ser uma lista');
  } else if (input.items.length === 0 || input.items.length > MAX_ITEMS) {
    v.add('items', `deve ter entre 1 e ${MAX_ITEMS} itens`);
  } else {
    input.items.forEach((raw, index) => {
      const item = parseItem(v, raw, index);
      if (item) items.push(item);
    });
  }
  v.throwIfInvalid();
  return { userId: userId ?? '', items };
}

function readIdempotencyKey(ctx: RequestContext): string | undefined {
  const raw = ctx.headers['idempotency-key'];
  if (raw === undefined) return undefined;
  const key = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? '';
  if (key.length === 0 || key.length > MAX_KEY_LENGTH) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'Dados de entrada inválidos', [
      { field: 'Idempotency-Key', message: `deve ter entre 1 e ${MAX_KEY_LENGTH} caracteres` },
    ]);
  }
  return key;
}

function orderNotFound(id: string): HttpError {
  return new HttpError(404, 'ORDER_NOT_FOUND', `Pedido ${id} não encontrado`);
}

export function createOrdersApp(auth: AuthConfig, upstream: UsersGatewayConfig): Server {
  const store = new OrdersStore();
  const idempotency = new IdempotencyStore();
  const users = new UsersGateway(upstream);
  const router = new Router();

  router.add('GET', '/health', () => json(200, { status: 'ok', service: 'orders' }), { isPublic: true });
  registerTokenRoute(router, auth);

  router.add('POST', '/orders', async (ctx) => {
    const input = parseNewOrder(ctx.body);
    const key = readIdempotencyKey(ctx);

    const createOrder = async (): Promise<string> => {
      await users.ensureUserExists(input.userId, {
        authorization: ctx.headers.authorization ?? '',
        requestId: ctx.requestId,
      });
      return store.create(input.userId, input.items).id;
    };

    if (key === undefined) {
      const order = store.get(await createOrder());
      return json(201, order, { location: `/orders/${order?.id ?? ''}` });
    }

    const { orderId, replayed } = await idempotency.execute(ctx.principal, key, fingerprint(ctx.body), createOrder);
    const order = store.get(orderId);
    return json(replayed ? 200 : 201, order, {
      location: `/orders/${orderId}`,
      [REPLAY_HEADER]: String(replayed),
    });
  });

  router.add('GET', '/orders', ({ query }) => {
    const v = new Validator();
    const pagination = parsePagination(v, query);
    const userId = query.get('userId')?.trim() || undefined;
    const rawStatus = query.get('status');
    const status = rawStatus === null ? undefined : readEnum(v, rawStatus, 'status', ORDER_STATUSES);
    v.throwIfInvalid();
    const orders = store.list({ ...(userId ? { userId } : {}), ...(status ? { status } : {}) });
    return json(200, paginate(orders, pagination));
  });

  router.add('GET', '/orders/:id', ({ params }) => {
    const id = params.id ?? '';
    const order = store.get(id);
    if (!order) throw orderNotFound(id);
    return json(200, order);
  });

  const transitionRoute = (target: OrderStatus) => ({ params }: RequestContext) => {
    const id = params.id ?? '';
    const order = store.transition(id, target);
    if (!order) throw orderNotFound(id);
    return json(200, order);
  };
  router.add('POST', '/orders/:id/pay', transitionRoute('paid'));
  router.add('POST', '/orders/:id/cancel', transitionRoute('cancelled'));

  return createApp({ router, authenticate: createAuthenticator(auth) });
}
