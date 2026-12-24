import type { JSONSchemaType } from 'ajv';
import type { Order, Page, User } from '../clients/types';
import { objectSchema, type ObjectSchema } from './object-schema';
import { orderSchema } from './order.schema';
import { userSchema } from './user.schema';

/** Envelope de lista paginada, igual em todas as listagens. Só muda o schema do item. */
function pageOf<T>(title: string, itemSchema: JSONSchemaType<T>): ObjectSchema<Page<T>> {
  return objectSchema<Page<T>>(
    {
      data: { type: 'array', items: itemSchema },
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
      total: { type: 'integer', minimum: 0 },
    },
    { title },
  );
}

export const userPageSchema = pageOf<User>('página de usuários', userSchema);
export const orderPageSchema = pageOf<Order>('página de pedidos', orderSchema);
