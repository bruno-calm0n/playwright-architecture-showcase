import { loadAuthConfig, readEnvInt } from '../shared/config';
import { closeOnSignals, startServer } from '../shared/http';
import { createUsersApp } from './app';

const port = readEnvInt('PORT', 3001);

startServer(createUsersApp(loadAuthConfig()), port, 'users-service')
  .then((server) => closeOnSignals([server]))
  .catch((error: unknown) => {
    console.error('[users-service] falha ao iniciar:', error);
    process.exit(1);
  });
