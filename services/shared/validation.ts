import { errors, type ErrorDetail } from './errors';

/** Acumula erros de validação para devolver todos de uma vez em `details`. */
export class Validator {
  private readonly details: ErrorDetail[] = [];

  add(field: string, message: string): void {
    this.details.push({ field, message });
  }

  get isValid(): boolean {
    return this.details.length === 0;
  }

  /** Lança 400 VALIDATION_ERROR se houver algum erro acumulado. */
  throwIfInvalid(): void {
    if (!this.isValid) throw errors.validation(this.details);
  }

  /** Rejeita campos que não fazem parte do contrato. */
  rejectUnknownFields(
    value: Record<string, unknown>,
    allowed: readonly string[],
    prefix = '',
  ): void {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) this.add(`${prefix}${key}`, 'campo não permitido');
    }
  }
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Exige que o corpo seja um objeto JSON. */
export function requireObjectBody(body: unknown): Record<string, unknown> {
  if (!isPlainObject(body)) {
    throw errors.validation([{ field: 'body', message: 'deve ser um objeto JSON' }]);
  }
  return body;
}

/**
 * Lê uma string obrigatória (ou opcional), aplicando trim e limite de tamanho.
 * Devolve `undefined` quando o valor é inválido ou ausente.
 */
export function readString(
  v: Validator,
  source: Record<string, unknown>,
  field: string,
  options: { required: boolean; maxLength: number; path?: string },
): string | undefined {
  const path = options.path ?? field;
  const raw = source[field];
  if (raw === undefined) {
    if (options.required) v.add(path, 'campo obrigatório');
    return undefined;
  }
  if (typeof raw !== 'string') {
    v.add(path, 'deve ser uma string');
    return undefined;
  }
  const value = raw.trim();
  if (value.length === 0) {
    v.add(path, 'não pode ser vazio');
    return undefined;
  }
  if (value.length > options.maxLength) {
    v.add(path, `deve ter no máximo ${options.maxLength} caracteres`);
    return undefined;
  }
  return value;
}

/** Lê um inteiro dentro de um intervalo fechado. */
export function readInteger(
  v: Validator,
  source: Record<string, unknown>,
  field: string,
  options: { required: boolean; min: number; max: number; path?: string },
): number | undefined {
  const path = options.path ?? field;
  const raw = source[field];
  if (raw === undefined) {
    if (options.required) v.add(path, 'campo obrigatório');
    return undefined;
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    v.add(path, 'deve ser um número inteiro');
    return undefined;
  }
  if (raw < options.min || raw > options.max) {
    v.add(path, `deve estar entre ${options.min} e ${options.max}`);
    return undefined;
  }
  return raw;
}

/** Lê um valor que precisa pertencer a uma lista fechada. */
export function readEnum<T extends string>(
  v: Validator,
  raw: unknown,
  path: string,
  allowed: readonly T[],
): T | undefined {
  if (typeof raw === 'string' && (allowed as readonly string[]).includes(raw)) return raw as T;
  v.add(path, `deve ser um destes valores: ${allowed.join(', ')}`);
  return undefined;
}
