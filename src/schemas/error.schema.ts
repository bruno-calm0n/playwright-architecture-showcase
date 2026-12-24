import type { JSONSchemaType } from 'ajv';
import type { ApiError, ApiErrorDetail } from '../clients/types';
import { objectSchema } from './object-schema';

const errorDetailSchema: JSONSchemaType<ApiErrorDetail> = {
  type: 'object',
  additionalProperties: false,
  required: ['field', 'message'],
  properties: {
    field: { type: 'string', minLength: 1 },
    message: { type: 'string', minLength: 1 },
  },
};

const apiErrorSchema = objectSchema<ApiError>(
  {
    code: { type: 'string', format: 'error-code' },
    message: { type: 'string', minLength: 1 },
    // Omitido quando não há detalhes: nunca vem nulo nem vazio.
    details: { type: 'array', items: errorDetailSchema, minItems: 1 },
  },
  { optional: ['details'] },
);

/** Formato padronizado de erro, comum aos dois serviços. */
export const errorSchema = objectSchema<{ error: ApiError }>({ error: apiErrorSchema }, { title: 'erro' });
