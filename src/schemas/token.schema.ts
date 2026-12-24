import type { JSONSchemaType } from 'ajv';
import type { TokenResponse } from '../clients/types';

/** Resposta de `POST /auth/token`. O token é opaco: o schema não descreve o conteúdo dele. */
export const tokenSchema: JSONSchemaType<TokenResponse> = {
  title: 'token',
  type: 'object',
  additionalProperties: false,
  required: ['accessToken', 'tokenType', 'expiresIn'],
  properties: {
    accessToken: { type: 'string', minLength: 1 },
    tokenType: { type: 'string', enum: ['Bearer'] },
    expiresIn: { type: 'integer', minimum: 0 },
  },
};
