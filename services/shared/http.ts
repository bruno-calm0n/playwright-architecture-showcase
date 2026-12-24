/**
 * Infraestrutura HTTP mínima sobre `node:http`: roteamento, leitura de JSON,
 * propagação de `x-request-id`, autenticação por rota e formato único de erro.
 */
import { randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import { errors, HttpError } from './errors';

const MAX_BODY_BYTES = 1024 * 1024;
const REQUEST_ID_PATTERN = /^[\w.:-]{1,128}$/;

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface RequestContext {
  readonly method: HttpMethod;
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
  readonly query: URLSearchParams;
  readonly headers: IncomingHttpHeaders;
  readonly body: unknown;
  readonly requestId: string;
  /** Identidade extraída do token. Vazia apenas em rotas públicas. */
  readonly principal: string;
}

export interface HandlerResult {
  readonly status: number;
  readonly body?: unknown;
  readonly headers?: Readonly<Record<string, string>>;
}

export type Handler = (ctx: RequestContext) => HandlerResult | Promise<HandlerResult>;

/** Valida o header Authorization e devolve a identidade, ou lança 401. */
export type Authenticator = (authorization: string | undefined) => string;

interface Route {
  readonly method: HttpMethod;
  readonly regex: RegExp;
  readonly keys: readonly string[];
  readonly handler: Handler;
  readonly isPublic: boolean;
}

type RouteMatch =
  | { readonly kind: 'found'; readonly route: Route; readonly params: Record<string, string> }
  | { readonly kind: 'method-not-allowed'; readonly allowed: readonly HttpMethod[] }
  | { readonly kind: 'not-found' };

export class Router {
  private readonly routes: Route[] = [];

  /** Registra uma rota. Padrões aceitam parâmetros no formato `/users/:id`. */
  add(method: HttpMethod, pattern: string, handler: Handler, options: { isPublic?: boolean } = {}): this {
    const keys: string[] = [];
    const source = pattern
      .split('/')
      .map((segment) => {
        if (segment.startsWith(':')) {
          keys.push(segment.slice(1));
          return '([^/]+)';
        }
        return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    this.routes.push({
      method,
      regex: new RegExp(`^${source}/?$`),
      keys,
      handler,
      isPublic: options.isPublic ?? false,
    });
    return this;
  }

  match(method: string, path: string): RouteMatch {
    const allowed: HttpMethod[] = [];
    for (const route of this.routes) {
      const result = route.regex.exec(path);
      if (!result) continue;
      if (route.method !== method) {
        allowed.push(route.method);
        continue;
      }
      const params: Record<string, string> = {};
      route.keys.forEach((key, index) => {
        params[key] = decodeParam(result[index + 1] ?? '');
      });
      return { kind: 'found', route, params };
    }
    return allowed.length > 0 ? { kind: 'method-not-allowed', allowed } : { kind: 'not-found' };
  }
}

/** Um escape percentual inválido é erro de quem chama, e não falha interna. */
function decodeParam(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    throw errors.invalidUrl();
  }
}

function parseUrl(target: string): URL {
  try {
    return new URL(target, 'http://localhost');
  } catch {
    throw errors.invalidUrl();
  }
}

export interface AppOptions {
  readonly router: Router;
  readonly authenticate: Authenticator;
}

export function createApp(options: AppOptions): Server {
  return createServer((req, res) => {
    void handleRequest(req, res, options);
  });
}

async function handleRequest(req: IncomingMessage, res: ServerResponse, options: AppOptions): Promise<void> {
  const requestId = resolveRequestId(req.headers['x-request-id']);
  try {
    // O corpo é lido antes de qualquer erro para não deixar bytes pendentes na conexão.
    const raw = await readRawBody(req);
    const method = req.method ?? 'GET';
    const url = parseUrl(req.url ?? '/');

    const match = options.router.match(method, url.pathname);
    if (match.kind === 'not-found') throw errors.routeNotFound(method, url.pathname);
    if (match.kind === 'method-not-allowed') throw errors.methodNotAllowed(match.allowed);

    const principal = match.route.isPublic ? '' : options.authenticate(req.headers.authorization);
    const body = parseJsonBody(raw, req.headers['content-type']);

    const result = await match.route.handler({
      method: match.route.method,
      path: url.pathname,
      params: match.params,
      query: url.searchParams,
      headers: req.headers,
      body,
      requestId,
      principal,
    });
    send(res, result.status, result.body, { ...result.headers, 'x-request-id': requestId });
  } catch (error) {
    const httpError = toHttpError(error);
    send(res, httpError.status, httpError.toBody(), { ...httpError.headers, 'x-request-id': requestId });
  }
}

function toHttpError(error: unknown): HttpError {
  if (error instanceof HttpError) return error;
  console.error('[erro inesperado]', error);
  return errors.internal();
}

/** Reaproveita o `x-request-id` recebido ou gera um novo. */
function resolveRequestId(header: string | string[] | undefined): string {
  const value = Array.isArray(header) ? header[0] : header;
  const trimmed = value?.trim();
  return trimmed && REQUEST_ID_PATTERN.test(trimmed) ? trimmed : randomUUID();
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    // Continua drenando o stream, mas descarta o excedente.
    if (size <= MAX_BODY_BYTES) chunks.push(buffer);
  }
  if (size > MAX_BODY_BYTES) throw errors.payloadTooLarge(MAX_BODY_BYTES);
  return Buffer.concat(chunks);
}

function parseJsonBody(raw: Buffer, contentType: string | undefined): unknown {
  if (raw.length === 0) return undefined;
  const mediaType = contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
  if (mediaType !== 'application/json' && !mediaType.endsWith('+json')) {
    throw errors.unsupportedMediaType();
  }
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw errors.invalidJson();
  }
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  headers: Readonly<Record<string, string>>,
): void {
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  if (status === 204 || body === undefined) {
    res.writeHead(status).end();
    return;
  }
  const payload = JSON.stringify(body);
  res
    .writeHead(status, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': Buffer.byteLength(payload),
    })
    .end(payload);
}

/** Atalho para respostas JSON nos handlers. */
export function json(status: number, body?: unknown, headers?: Record<string, string>): HandlerResult {
  return { status, ...(body === undefined ? {} : { body }), ...(headers ? { headers } : {}) };
}

/** Sobe o servidor na porta indicada e encerra de forma limpa em SIGINT/SIGTERM. */
export function startServer(server: Server, port: number, name: string): Promise<Server> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, () => {
      server.off('error', reject);
      console.log(`[${name}] ouvindo em http://localhost:${port}`);
      resolve(server);
    });
  });
}

export function closeOnSignals(servers: readonly Server[]): void {
  const shutdown = () => {
    for (const server of servers) {
      server.close();
      server.closeAllConnections();
    }
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
