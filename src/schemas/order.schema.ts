import type { JSONSchemaType } from 'ajv';
import type { Order, OrderItem } from '../clients/types';

const orderItemSchema: JSONSchemaType<OrderItem> = {
  type: 'object',
  additionalProperties: false,
  required: ['sku', 'qty', 'unitPrice'],
  properties: {
    sku: { type: 'string', minLength: 1, maxLength: 64 },
    qty: { type: 'integer', minimum: 1, maximum: 1000 },
    unitPrice: { type: 'number', minimum: 0, maximum: 1_000_000 },
  },
};

export const orderSchema: JSONSchemaType<Order> = {
  title: 'pedido',
  type: 'object',
  additionalProperties: false,
  required: ['id', 'userId', 'items', 'total', 'status', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    userId: { type: 'string', format: 'uuid' },
    items: { type: 'array', items: orderItemSchema, minItems: 1, maxItems: 50 },
    total: { type: 'number', minimum: 0 },
    status: { type: 'string', enum: ['created', 'paid', 'cancelled'] },
    createdAt: { type: 'string', format: 'iso-date-time' },
    updatedAt: { type: 'string', format: 'iso-date-time' },
  },
};
