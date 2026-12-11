import type { APIRequestContext } from '@playwright/test';
import type { ApiError } from './types';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT';

export type QueryParams = Record<string, string | number | boolean | undefined>;

export interface RequestOptions {
  /** Headers extras. Um `authorization` explícito substitui o token do client. */
  headers?: Record<string, string>;
  query?: QueryParams;
  /** Corpo serializado como JSON. */
  data?: unknown;
  /**
   * Sobrescreve o token só nesta chamada. `null` envia a requisição sem
   * autenticação, para cenários negativos.
   */
  token?: string | null;
}

/** Resposta já lida e parseada, com o tempo medido da chamada. */
export interface ApiResponse<T> {
  readonly method: HttpMethod;
  readonly url: string;
  readonly status: number;
  readonly ok: boolean;
  /** Headers com nomes em minúsculas. */
  readonly headers: Readonly<Record<string, string>>;
  /** Corpo JSON parseado. `undefined` quando a resposta não tem corpo. */
  readonly body: T;
  /** Bloco `error` do formato padronizado, presente em respostas 4xx e 5xx. */
  readonly error: ApiError | undefined;
  readonly rawBody: string;
  readonly durationMs: number;
}

function isJson(contentType: string | undefined): boolean {
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  return mediaType === 'application/json' || mediaType.endsWith('+json');
}

function extractError(status: number, body: unknown): ApiError | undefined {
  if (status < 400 || typeof body !== 'object' || body === null) return undefined;
  const error = (body as { error?: unknown }).error;
  return typeof error === 'object' && error !== null ? (error as ApiError) : undefined;
}

/**
 * Base dos clients HTTP: monta URL e headers, injeta o token Bearer,
 * mede a duração e parseia o JSON. Nunca falha por status HTTP:
 * quem decide o que é esperado é o teste.
 */
export abstract class BaseClient {
  constructor(
    protected readonly request: APIRequestContext,
    protected readonly baseUrl: string,
    protected readonly token?: string,
  ) {}

  protected async send<T>(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    const url = this.buildUrl(path, options.query);
    const headers = this.buildHeaders(options);

    const startedAt = performance.now();
    const response = await this.request.fetch(url, {
      method,
      headers,
      ...(options.data === undefined ? {} : { data: options.data }),
      failOnStatusCode: false,
    });
    const rawBody = await response.text();
    const durationMs = performance.now() - startedAt;

    const responseHeaders = response.headers();
    const body = this.parseBody(rawBody, responseHeaders['content-type'], method, url);

    return {
      method,
      url,
      status: response.status(),
      ok: response.ok(),
      headers: responseHeaders,
      body: body as T,
      error: extractError(response.status(), body),
      rawBody,
      durationMs,
    };
  }

  private buildUrl(path: string, query: QueryParams | undefined): string {
    // Caminho relativo preserva um eventual prefixo da base (ex.: https://host/api).
    const url = new URL(path.replace(/^\/+/, ''), `${this.baseUrl}/`);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    return url.toString();
  }

  private buildHeaders(options: RequestOptions): Record<string, string> {
    const headers: Record<string, string> = { ...options.headers };
    const hasExplicitAuth = Object.keys(headers).some((name) => name.toLowerCase() === 'authorization');
    const token = options.token === undefined ? this.token : options.token;
    if (!hasExplicitAuth && token) headers.authorization = `Bearer ${token}`;
    return headers;
  }

  private parseBody(rawBody: string, contentType: string | undefined, method: HttpMethod, url: string): unknown {
    if (rawBody.length === 0) return undefined;
    if (!isJson(contentType)) return rawBody;
    try {
      return JSON.parse(rawBody);
    } catch {
      throw new Error(`Resposta de ${method} ${url} declara JSON, mas o corpo é inválido: ${rawBody.slice(0, 200)}`);
    }
  }
}
