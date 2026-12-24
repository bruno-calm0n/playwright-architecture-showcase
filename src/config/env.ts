/**
 * Configuração da suíte lida das variáveis de ambiente.
 *
 * Os valores padrão apontam para os serviços locais. Em outro ambiente,
 * basta definir as variáveis e usar SKIP_SERVICES=1 para não subir os mocks.
 */

/** Credenciais padrão dos serviços mock locais. Não são segredos reais. */
const LOCAL_CLIENT_ID = 'qa-suite';
const LOCAL_CLIENT_SECRET = 'local-dev-secret';

function readString(name: string, fallback: string): string {
  const value = process.env[name]?.trim();
  return value ? value : fallback;
}

function readUrl(name: string, fallback: string): string {
  const value = readString(name, fallback);
  try {
    new URL(value);
  } catch {
    throw new Error(`Variável de ambiente ${name} não é uma URL válida: "${value}"`);
  }
  // Remove barra final para padronizar a montagem de caminhos.
  return value.replace(/\/+$/, '');
}

function readFlag(name: string): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  return value === '1' || value === 'true';
}

function readPositiveNumber(name: string, fallback: number): number {
  const value = Number(readString(name, String(fallback)));
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Variável de ambiente ${name} deve ser um número maior que zero: "${process.env[name]}"`);
  }
  return value;
}

export interface Env {
  readonly usersUrl: string;
  readonly ordersUrl: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly skipServices: boolean;
  /** Multiplica os orçamentos de tempo de resposta. Use acima de 1 em ambientes mais lentos. */
  readonly perfBudgetFactor: number;
}

export const env: Env = Object.freeze({
  usersUrl: readUrl('USERS_URL', 'http://localhost:3001'),
  ordersUrl: readUrl('ORDERS_URL', 'http://localhost:3002'),
  clientId: readString('QA_CLIENT_ID', LOCAL_CLIENT_ID),
  clientSecret: readString('QA_CLIENT_SECRET', LOCAL_CLIENT_SECRET),
  skipServices: readFlag('SKIP_SERVICES'),
  perfBudgetFactor: readPositiveNumber('PERF_BUDGET_FACTOR', 1),
});
