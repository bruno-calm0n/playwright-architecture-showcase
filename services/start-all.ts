/**
 * Sobe os dois serviços no mesmo processo, para uso manual (`npm run services`).
 * Portas: USERS_PORT (padrão 3001) e ORDERS_PORT (padrão 3002).
 */
import { createOrdersApp } from './orders/app';
import { loadAuthConfig, readEnvInt } from './shared/config';
import { closeOnSignals, startServer } from './shared/http';
import { createUsersApp } from './users/app';

const usersPort = readEnvInt('USERS_PORT', 3001);
const ordersPort = readEnvInt('ORDERS_PORT', 3002);
const auth = loadAuthConfig();

async function main(): Promise<void> {
  const users = await startServer(createUsersApp(auth), usersPort, 'users-service');
  const orders = await startServer(
    createOrdersApp(auth, {
      usersUrl: `http://localhost:${usersPort}`,
      timeoutMs: readEnvInt('UPSTREAM_TIMEOUT_MS', 2000),
    }),
    ordersPort,
    'orders-service',
  );
  closeOnSignals([users, orders]);
}

main().catch((error: unknown) => {
  console.error('[services] falha ao iniciar:', error);
  process.exit(1);
});
