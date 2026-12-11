/**
 * Autenticação Bearer com token assinado por HMAC-SHA256.
 *
 * Formato do token: base64url(JSON das claims) + "." + base64url(assinatura).
 * Os dois serviços compartilham a chave de assinatura, então um token emitido
 * por qualquer um deles é aceito pelo outro.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AuthConfig } from './config';
import { HttpError } from './errors';
import { json, type Authenticator, type Router } from './http';
import { readInteger, readString, requireObjectBody, Validator } from './validation';

/** Limite do hook `ttlSeconds`: até 24 h, inclusive valores negativos. */
const MAX_TTL_SECONDS = 24 * 60 * 60;

interface TokenClaims {
  readonly sub: string;
  readonly iat: number;
  readonly exp: number;
}

function unauthorized(code: string, message: string): HttpError {
  return new HttpError(401, code, message, [], { 'www-authenticate': 'Bearer' });
}

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function nowInSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

export function issueToken(config: AuthConfig, subject: string, ttlSeconds: number): string {
  const iat = nowInSeconds();
  const claims: TokenClaims = { sub: subject, iat, exp: iat + ttlSeconds };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(payload, config.signingSecret)}`;
}

function parseClaims(payload: string): TokenClaims | undefined {
  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (
      typeof claims === 'object' &&
      claims !== null &&
      typeof (claims as TokenClaims).sub === 'string' &&
      Number.isInteger((claims as TokenClaims).iat) &&
      Number.isInteger((claims as TokenClaims).exp)
    ) {
      return claims as TokenClaims;
    }
  } catch {
    // Cai no retorno abaixo: payload malformado.
  }
  return undefined;
}

export function verifyToken(config: AuthConfig, token: string): TokenClaims {
  const parts = token.split('.');
  const [payload, signature] = parts;
  if (parts.length !== 2 || !payload || !signature) {
    throw unauthorized('INVALID_TOKEN', 'Token malformado');
  }
  if (!safeEqual(signature, sign(payload, config.signingSecret))) {
    throw unauthorized('INVALID_TOKEN', 'Assinatura do token inválida');
  }
  const claims = parseClaims(payload);
  if (!claims) throw unauthorized('INVALID_TOKEN', 'Token malformado');
  if (claims.exp <= nowInSeconds()) throw unauthorized('TOKEN_EXPIRED', 'Token expirado');
  return claims;
}

export function createAuthenticator(config: AuthConfig): Authenticator {
  return (authorization) => {
    const header = authorization?.trim();
    if (!header) throw unauthorized('MISSING_TOKEN', 'Header Authorization ausente');
    const [scheme, token, ...rest] = header.split(/\s+/);
    if (scheme?.toLowerCase() !== 'bearer') {
      throw unauthorized('INVALID_AUTH_SCHEME', 'Esquema de autenticação deve ser Bearer');
    }
    if (!token || rest.length > 0) throw unauthorized('INVALID_TOKEN', 'Token malformado');
    return verifyToken(config, token).sub;
  };
}

/** Registra `POST /auth/token` (rota pública). */
export function registerTokenRoute(router: Router, config: AuthConfig): void {
  router.add(
    'POST',
    '/auth/token',
    ({ body }) => {
      const input = requireObjectBody(body);
      const v = new Validator();
      v.rejectUnknownFields(input, ['clientId', 'clientSecret', 'ttlSeconds']);
      const clientId = readString(v, input, 'clientId', { required: true, maxLength: 200 });
      const clientSecret = readString(v, input, 'clientSecret', { required: true, maxLength: 200 });
      const ttlSeconds = readInteger(v, input, 'ttlSeconds', {
        required: false,
        min: -MAX_TTL_SECONDS,
        max: MAX_TTL_SECONDS,
      });
      v.throwIfInvalid();

      // Compara as duas credenciais sempre, para não revelar qual delas falhou.
      const idOk = safeEqual(clientId ?? '', config.clientId);
      const secretOk = safeEqual(clientSecret ?? '', config.clientSecret);
      if (!idOk || !secretOk) {
        throw new HttpError(401, 'INVALID_CREDENTIALS', 'Credenciais inválidas');
      }

      const ttl = ttlSeconds ?? config.defaultTtlSeconds;
      return json(200, {
        accessToken: issueToken(config, config.clientId, ttl),
        tokenType: 'Bearer',
        expiresIn: Math.max(ttl, 0),
      });
    },
    { isPublic: true },
  );
}
