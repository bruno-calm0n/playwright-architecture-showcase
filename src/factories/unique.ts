import { randomUUID } from 'node:crypto';

/**
 * Geradores de valores únicos. Cada teste usa os próprios dados, o que permite
 * rodar em paralelo sem colisão e sem depender de ordem.
 */

/** Identificador único, com prefixo legível. */
export function uniqueId(prefix = 'qa'): string {
  return `${prefix}-${randomUUID()}`;
}

/**
 * Prefixo exclusivo para agrupar dados de um único teste. Usado com o filtro
 * `q` da listagem, para que o teste enxergue só o que ele mesmo criou.
 */
export function uniquePrefix(label = 'qa'): string {
  return `${label}-${randomUUID().slice(0, 8)}`;
}

/** Email único. Com `prefix`, todos os emails do grupo compartilham o mesmo início. */
export function uniqueEmail(prefix = 'qa'): string {
  return `${prefix}.${randomUUID()}@example.test`.toLowerCase();
}

export function uniqueIdempotencyKey(): string {
  return uniqueId('idem');
}
