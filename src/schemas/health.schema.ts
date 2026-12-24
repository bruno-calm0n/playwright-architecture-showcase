import type { JSONSchemaType } from 'ajv';
import type { HealthResponse } from '../clients/types';

export const healthSchema: JSONSchemaType<HealthResponse> = {
  title: 'health',
  type: 'object',
  additionalProperties: false,
  required: ['status', 'service'],
  properties: {
    status: { type: 'string', enum: ['ok'] },
    service: { type: 'string', enum: ['users', 'orders'] },
  },
};
