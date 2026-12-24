/**
 * Orders-service dedicado a um teste, com um stub no lugar do users-service.
 *
 * O eco do `x-request-id` na resposta não prova que ele chegou ao upstream.
 * Com o stub, o teste lê a chamada que o orders-service fez de fato.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { env } from '../config/env';

const PROJECT_ROOT = resolve(__dirname, '../..');
const START_TIMEOUT_MS = 15_000;

/** Requisição recebida pelo stub do users-service. */
export interface UpstreamRequest {
  readonly method: string | undefined;
  readonly path: string | undefined;
  readonly headers: IncomingHttpHeaders;
}

export interface IsolatedOrders {
  readonly url: string;
  /** Chamadas recebidas pelo stub, na ordem de chegada. */
  readonly upstreamRequests: readonly UpstreamRequest[];
  stop(): Promise<void>;
}

async function listen(server: Server, host?: string): Promise<number> {
  server.listen(0, host);
  await once(server, 'listening');
  return (server.address() as AddressInfo).port;
}

async function close(server: Server): Promise<void> {
  const closed = once(server, 'close');
  server.close();
  // Sem isto, uma conexão keep-alive aberta impediria o encerramento.
  server.closeAllConnections();
  await closed;
}

/** O serviço não informa a porta quando recebe PORT=0, então ela é escolhida aqui. */
async function findFreePort(): Promise<number> {
  const probe = createServer();
  const port = await listen(probe);
  await close(probe);
  return port;
}

/** Aguarda o serviço avisar que está ouvindo. Falha se ele encerrar antes ou demorar demais. */
function waitUntilReady(child: ChildProcess): Promise<void> {
  return new Promise((resolveReady, reject) => {
    let output = '';
    const fail = (reason: string) => {
      clearTimeout(timer);
      reject(new Error(`O orders-service dedicado não subiu: ${reason}. Saída:\n${output}`));
    };
    const timer = setTimeout(() => fail(`sem resposta em ${START_TIMEOUT_MS} ms`), START_TIMEOUT_MS);
    const onOutput = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      if (!output.includes('ouvindo em')) return;
      clearTimeout(timer);
      resolveReady();
    };
    child.stdout?.on('data', onOutput);
    child.stderr?.on('data', onOutput);
    child.once('error', (error) => fail(error.message));
    child.once('exit', (code) => fail(`processo encerrado com código ${code}`));
  });
}

async function startOrdersService(usersUrl: string): Promise<{ url: string; stop: () => Promise<void> }> {
  const port = await findFreePort();
  // `node --import tsx` usa um único processo. O comando `tsx` criaria um processo filho,
  // que continuaria vivo no Windows depois de encerrar o pai.
  const child = spawn(process.execPath, ['--import', 'tsx', 'services/orders/main.ts'], {
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      QA_CLIENT_ID: env.clientId,
      QA_CLIENT_SECRET: env.clientSecret,
      PORT: String(port),
      USERS_URL: usersUrl,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  // Rede de segurança para o caso de o worker sair sem executar o teardown.
  const killOnExit = () => child.kill('SIGKILL');
  process.once('exit', killOnExit);

  const stop = async () => {
    process.off('exit', killOnExit);
    // `pid` indefinido: o processo nem chegou a ser criado.
    if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit');
    // O serviço só guarda estado em memória: não há o que encerrar de forma graciosa.
    child.kill('SIGKILL');
    await exited;
  };

  try {
    await waitUntilReady(child);
  } catch (error) {
    await stop();
    throw error;
  }
  return { url: `http://localhost:${port}`, stop };
}

/** Sobe o stub e o orders-service apontado para ele. Quem chama deve garantir o `stop`. */
export async function startIsolatedOrders(): Promise<IsolatedOrders> {
  const upstreamRequests: UpstreamRequest[] = [];
  const stub = createServer((req, res) => {
    upstreamRequests.push({ method: req.method, path: req.url, headers: req.headers });
    // Para o orders-service, 200 significa que o usuário existe. O corpo não é usado.
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}');
  });
  const stubPort = await listen(stub, '127.0.0.1');

  try {
    const service = await startOrdersService(`http://127.0.0.1:${stubPort}`);
    return {
      url: service.url,
      upstreamRequests,
      stop: async () => {
        await service.stop();
        await close(stub);
      },
    };
  } catch (error) {
    await close(stub);
    throw error;
  }
}
