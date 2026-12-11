import type { Server } from 'node:http';
import { createAuthenticator, registerTokenRoute } from '../shared/auth';
import type { AuthConfig } from '../shared/config';
import { HttpError } from '../shared/errors';
import { createApp, json, Router } from '../shared/http';
import { paginate, parsePagination } from '../shared/pagination';
import { readEnum, readString, requireObjectBody, Validator } from '../shared/validation';
import { FaultRegistry, parseFault } from './faults';
import { USER_ROLES, UsersStore, type NewUser, type UserChanges, type UserRole } from './store';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USER_FIELDS = ['email', 'name', 'role'] as const;

function userNotFound(id: string): HttpError {
  return new HttpError(404, 'USER_NOT_FOUND', `Usuário ${id} não encontrado`);
}

function emailTaken(email: string): HttpError {
  return new HttpError(409, 'EMAIL_TAKEN', `O email ${email} já está em uso`);
}

/** Valida os campos de usuário. Em `partial`, todos são opcionais, mas ao menos um é exigido. */
function parseUserInput(body: unknown, partial: boolean): UserChanges {
  const input = requireObjectBody(body);
  const v = new Validator();
  v.rejectUnknownFields(input, USER_FIELDS);

  const email = readString(v, input, 'email', { required: !partial, maxLength: 254 });
  if (email !== undefined && !EMAIL_PATTERN.test(email)) v.add('email', 'formato de email inválido');

  const name = readString(v, input, 'name', { required: !partial, maxLength: 100 });

  let role: UserRole | undefined;
  if (input.role !== undefined) role = readEnum(v, input.role, 'role', USER_ROLES);

  if (partial && Object.keys(input).length === 0) {
    v.add('body', `informe ao menos um destes campos: ${USER_FIELDS.join(', ')}`);
  }
  v.throwIfInvalid();

  return {
    ...(email === undefined ? {} : { email: email.toLowerCase() }),
    ...(name === undefined ? {} : { name }),
    ...(role === undefined ? {} : { role }),
  };
}

export function createUsersApp(auth: AuthConfig): Server {
  const store = new UsersStore();
  const faults = new FaultRegistry();
  const router = new Router();

  router.add('GET', '/health', () => json(200, { status: 'ok', service: 'users' }), { isPublic: true });
  registerTokenRoute(router, auth);

  router.add('POST', '/users', ({ body }) => {
    const input = parseUserInput(body, false);
    const newUser: NewUser = {
      email: input.email ?? '',
      name: input.name ?? '',
      role: input.role ?? 'customer',
    };
    if (store.findByEmail(newUser.email)) throw emailTaken(newUser.email);
    const user = store.create(newUser);
    return json(201, user, { location: `/users/${user.id}` });
  });

  router.add('GET', '/users', ({ query }) => {
    const v = new Validator();
    const pagination = parsePagination(v, query);
    const rawRole = query.get('role');
    const role = rawRole === null ? undefined : readEnum(v, rawRole, 'role', USER_ROLES);
    const q = query.get('q')?.trim() || undefined;
    v.throwIfInvalid();
    const users = store.list({ ...(role ? { role } : {}), ...(q ? { q } : {}) });
    return json(200, paginate(users, pagination));
  });

  router.add('GET', '/users/:id', async ({ params }) => {
    const id = params.id ?? '';
    await faults.apply(id);
    const user = store.get(id);
    if (!user) throw userNotFound(id);
    return json(200, user);
  });

  router.add('PATCH', '/users/:id', ({ params, body }) => {
    const id = params.id ?? '';
    if (!store.get(id)) throw userNotFound(id);
    const changes = parseUserInput(body, true);
    if (changes.email !== undefined) {
      const owner = store.findByEmail(changes.email);
      if (owner && owner.id !== id) throw emailTaken(changes.email);
    }
    return json(200, store.update(id, changes));
  });

  router.add('DELETE', '/users/:id', ({ params }) => {
    const id = params.id ?? '';
    if (!store.delete(id)) throw userNotFound(id);
    return json(204);
  });

  router.add('POST', '/admin/faults', ({ body }) => {
    const fault = parseFault(body);
    faults.set(fault);
    return json(201, fault);
  });

  router.add('DELETE', '/admin/faults/:userId', ({ params }) => {
    // Idempotente: remover uma falha inexistente também devolve 204, o que simplifica a limpeza.
    faults.clear(params.userId ?? '');
    return json(204);
  });

  return createApp({ router, authenticate: createAuthenticator(auth) });
}
