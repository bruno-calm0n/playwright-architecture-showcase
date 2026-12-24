/**
 * Erros HTTP padronizados dos serviços.
 *
 * Todo erro sai no formato:
 * { "error": { "code": "...", "message": "...", "details"?: [...] } }
 */

export interface ErrorDetail {
  readonly field: string;
  readonly message: string;
}

export interface ErrorBody {
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly details?: readonly ErrorDetail[];
  };
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: readonly ErrorDetail[] = [],
    readonly headers: Readonly<Record<string, string>> = {},
  ) {
    super(message);
    this.name = 'HttpError';
  }

  toBody(): ErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details.length > 0 ? { details: this.details } : {}),
      },
    };
  }
}

/** Fábricas dos erros comuns aos dois serviços. */
export const errors = {
  validation: (details: readonly ErrorDetail[]) =>
    new HttpError(400, 'VALIDATION_ERROR', 'Dados de entrada inválidos', details),

  invalidUrl: () => new HttpError(400, 'INVALID_URL', 'A URL da requisição é inválida'),

  invalidJson: () => new HttpError(400, 'INVALID_JSON', 'O corpo da requisição não é um JSON válido'),

  unsupportedMediaType: () =>
    new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'O corpo da requisição deve ser application/json'),

  payloadTooLarge: (limitBytes: number) =>
    new HttpError(413, 'PAYLOAD_TOO_LARGE', `O corpo da requisição excede ${limitBytes} bytes`),

  routeNotFound: (method: string, path: string) =>
    new HttpError(404, 'ROUTE_NOT_FOUND', `Rota não encontrada: ${method} ${path}`),

  methodNotAllowed: (allowed: readonly string[]) =>
    new HttpError(405, 'METHOD_NOT_ALLOWED', 'Método não permitido nesta rota', [], {
      allow: allowed.join(', '),
    }),

  internal: () => new HttpError(500, 'INTERNAL_ERROR', 'Erro interno inesperado'),
};
