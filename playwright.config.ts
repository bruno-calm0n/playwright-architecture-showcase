import { defineConfig } from '@playwright/test';
import { env } from './src/config/env';

const isCI = !!process.env.CI;

/**
 * Em `npm run test:report` o relatório HTML abre ao final, com ou sem falhas.
 * O npm informa o nome do script em execução, o que dispensa variável de ambiente por sistema.
 */
const openReport = process.env.npm_lifecycle_event === 'test:report';

/** Porta de uma URL local, usada para subir o serviço no lugar certo. */
function portOf(url: string): string {
  const { port, protocol } = new URL(url);
  return port || (protocol === 'https:' ? '443' : '80');
}

/** Credenciais repassadas aos serviços para que emitam tokens aceitos pela suíte. */
const authEnv = {
  QA_CLIENT_ID: env.clientId,
  QA_CLIENT_SECRET: env.clientSecret,
};

/**
 * Serviços mock locais. Com SKIP_SERVICES=1 nada é iniciado e a suíte usa
 * USERS_URL e ORDERS_URL de outro ambiente.
 */
const webServer = [
  {
    name: 'users',
    command: 'npx tsx services/users/main.ts',
    url: `${env.usersUrl}/health`,
    env: { ...authEnv, PORT: portOf(env.usersUrl) },
    reuseExistingServer: !isCI,
    timeout: 30_000,
  },
  {
    name: 'orders',
    command: 'npx tsx services/orders/main.ts',
    url: `${env.ordersUrl}/health`,
    env: { ...authEnv, PORT: portOf(env.ordersUrl), USERS_URL: env.usersUrl },
    reuseExistingServer: !isCI,
    timeout: 30_000,
  },
];

/**
 * Configuração da suíte de API.
 * Não há browsers: os testes usam apenas o contexto de requisição do Playwright.
 *
 * Tags, selecionadas com `--grep`:
 * - `@regression`: todos os testes dos serviços. Fica no `describe` de cada spec.
 * - `@smoke`: subconjunto dos fluxos críticos. Fica no próprio teste.
 * Os testes de `tests/support` não têm tag porque verificam a suíte, e não os serviços.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  ...(isCI ? { workers: 2 } : {}),
  // No CI cada shard gera um blob, e o workflow une todos em um único relatório HTML.
  reporter: isCI
    ? [['list'], ['blob']]
    : [['list'], ['html', { open: openReport ? 'always' : 'never' }]],
  use: {
    extraHTTPHeaders: {
      accept: 'application/json',
    },
  },
  ...(env.skipServices ? {} : { webServer }),
});
