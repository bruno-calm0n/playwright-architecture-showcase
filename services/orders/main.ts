import { loadAuthConfig, readEnvInt, readEnvString } from '../shared/config';
import { closeOnSignals, startServer } from '../shared/http';
import { createOrdersApp } from './app';

const port = readEnvInt('PORT', 3002);
const upstream = {
  usersUrl: readEnvString('USERS_URL', 'http://localhost:3001').replace(/\/+$/, ''),
  timeoutMs: readEnvInt('UPSTREAM_TIMEOUT_MS', 2000),
};

startServer(createOrdersApp(loadAuthConfig(), upstream), port, 'orders-service')
  .then((server) => closeOnSignals([server]))
  .catch((error: unknown) => {
    console.error('[orders-service] falha ao iniciar:', error);
    process.exit(1);
  });
