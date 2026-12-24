import type { JSONSchemaType } from 'ajv';
import type { User } from '../clients/types';

/** `JSONSchemaType<User>` faz o typecheck falhar se o schema e o tipo divergirem. */
export const userSchema: JSONSchemaType<User> = {
  title: 'usuário',
  type: 'object',
  additionalProperties: false,
  required: ['id', 'email', 'name', 'role', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'string', format: 'uuid' },
    email: { type: 'string', format: 'email', maxLength: 254 },
    name: { type: 'string', minLength: 1, maxLength: 100 },
    role: { type: 'string', enum: ['admin', 'customer'] },
    createdAt: { type: 'string', format: 'iso-date-time' },
    updatedAt: { type: 'string', format: 'iso-date-time' },
  },
};
