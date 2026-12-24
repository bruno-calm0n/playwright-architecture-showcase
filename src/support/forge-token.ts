import { createHmac, randomUUID } from 'node:crypto';

/**
 * Adulteração de tokens para cenários negativos. Parte sempre de um token real,
 * para que a única diferença em relação a um token aceito seja a adulteração.
 */

function splitToken(token: string): { payload: string; signature: string } {
  const [payload, signature, ...rest] = token.split('.');
  if (!payload || !signature || rest.length > 0) {
    throw new Error('Token em formato inesperado: era esperado "payload.assinatura"');
  }
  return { payload, signature };
}

/** Mantém o payload e assina de novo com uma chave que o serviço não conhece. */
export function signWithUnknownKey(token: string): string {
  const { payload } = splitToken(token);
  return `${payload}.${createHmac('sha256', randomUUID()).update(payload).digest('base64url')}`;
}

/** Altera claims do payload e mantém a assinatura original. */
export function tamperClaims(token: string, changes: Record<string, unknown>): string {
  const { payload, signature } = splitToken(token);
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>;
  const tampered = Buffer.from(JSON.stringify({ ...claims, ...changes })).toString('base64url');
  return `${tampered}.${signature}`;
}
