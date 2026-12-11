/**
 * Configuração comum dos serviços mock, lida das variáveis de ambiente.
 *
 * Os serviços são o sistema sob teste: não importam nada de `src/`.
 * Os valores padrão das credenciais coincidem com os da suíte para que
 * tudo funcione localmente sem configuração. Não são segredos reais.
 */

export interface AuthConfig {
  readonly clientId: string;
  readonly clientSecret: string;
  /** Chave HMAC compartilhada entre os serviços para assinar e validar tokens. */
  readonly signingSecret: string;
  readonly defaultTtlSeconds: number;
}

export function readEnvString(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

export function readEnvInt(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Variável de ambiente ${name} deve ser um inteiro não negativo: "${raw}"`);
  }
  return value;
}

export function loadAuthConfig(): AuthConfig {
  return {
    clientId: readEnvString('QA_CLIENT_ID', 'qa-suite'),
    clientSecret: readEnvString('QA_CLIENT_SECRET', 'local-dev-secret'),
    signingSecret: readEnvString('AUTH_SIGNING_SECRET', 'local-dev-signing-key'),
    defaultTtlSeconds: readEnvInt('AUTH_TOKEN_TTL_SECONDS', 3600),
  };
}
