import { defineConfig } from '@playwright/test';

const isCI = !!process.env.CI;

/**
 * Configuração mínima da suíte de API.
 * Não há browsers: os testes usam apenas o contexto de requisição do Playwright.
 */
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  ...(isCI ? { workers: 2 } : {}),
  reporter: isCI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    extraHTTPHeaders: {
      accept: 'application/json',
    },
  },
});
