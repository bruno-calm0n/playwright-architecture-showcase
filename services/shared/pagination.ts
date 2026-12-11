import { Validator } from './validation';

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 100;

export interface Pagination {
  readonly page: number;
  readonly limit: number;
}

export interface Page<T> {
  readonly data: readonly T[];
  readonly page: number;
  readonly limit: number;
  readonly total: number;
}

function parsePositiveInt(
  v: Validator,
  query: URLSearchParams,
  name: string,
  fallback: number,
  max: number,
): number {
  const raw = query.get(name);
  if (raw === null) return fallback;
  if (!/^\d+$/.test(raw)) {
    v.add(name, 'deve ser um número inteiro positivo');
    return fallback;
  }
  const value = Number(raw);
  if (value < 1 || value > max) {
    v.add(name, `deve estar entre 1 e ${max}`);
    return fallback;
  }
  return value;
}

/** Lê `page` e `limit` da query string. Erros vão para o validator informado. */
export function parsePagination(v: Validator, query: URLSearchParams): Pagination {
  return {
    page: parsePositiveInt(v, query, 'page', DEFAULT_PAGE, Number.MAX_SAFE_INTEGER),
    limit: parsePositiveInt(v, query, 'limit', DEFAULT_LIMIT, MAX_LIMIT),
  };
}

export function paginate<T>(items: readonly T[], { page, limit }: Pagination): Page<T> {
  const start = (page - 1) * limit;
  return { data: items.slice(start, start + limit), page, limit, total: items.length };
}
