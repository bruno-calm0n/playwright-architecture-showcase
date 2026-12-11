/**
 * Suporte ao header `Idempotency-Key` na criação de pedidos.
 *
 * - Mesma chave e mesmo corpo: devolve o pedido original (replay).
 * - Mesma chave e corpo diferente: 422 IDEMPOTENCY_KEY_REUSED.
 * - Requisições concorrentes com a mesma chave aguardam a primeira, sem duplicar o pedido.
 *
 * As chaves são escopadas pela identidade do token, para que clientes diferentes não colidam.
 */
import { createHash } from 'node:crypto';
import { HttpError } from '../shared/errors';

export const MAX_KEY_LENGTH = 255;

interface Entry {
  readonly fingerprint: string;
  readonly result: Promise<string>;
}

export interface IdempotentResult {
  readonly orderId: string;
  readonly replayed: boolean;
}

/** JSON com chaves ordenadas: o mesmo conteúdo gera a mesma impressão digital. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export function fingerprint(body: unknown): string {
  return createHash('sha256').update(canonicalJson(body)).digest('hex');
}

export class IdempotencyStore {
  private readonly entries = new Map<string, Entry>();

  /** Executa `create` uma única vez por chave e devolve o id do pedido. */
  async execute(
    scope: string,
    key: string,
    bodyFingerprint: string,
    create: () => Promise<string>,
  ): Promise<IdempotentResult> {
    const storageKey = `${scope}:${key}`;
    const existing = this.entries.get(storageKey);
    if (existing) {
      if (existing.fingerprint !== bodyFingerprint) {
        throw new HttpError(
          422,
          'IDEMPOTENCY_KEY_REUSED',
          'Esta Idempotency-Key já foi usada com um corpo diferente',
        );
      }
      return { orderId: await existing.result, replayed: true };
    }

    const result = create();
    this.entries.set(storageKey, { fingerprint: bodyFingerprint, result });
    try {
      return { orderId: await result, replayed: false };
    } catch (error) {
      // Falhou: libera a chave para permitir nova tentativa.
      this.entries.delete(storageKey);
      throw error;
    }
  }
}
