import type { User } from '../../src/clients';
import { uniquePrefix } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, userPageSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

/**
 * A listagem é global e outros testes rodam em paralelo. Por isso cada teste
 * cria um grupo com prefixo de email único e filtra por ele com `q`.
 */
test.describe('Usuários: listagem', { tag: '@regression' }, () => {
  test('devolve só os usuários do prefixo, no formato de página', { tag: '@smoke' }, async ({ usersClient, createUser }) => {
    const prefix = uniquePrefix('lista');
    const created = [
      await createUser({ emailPrefix: prefix }),
      await createUser({ emailPrefix: prefix }),
      await createUser({ emailPrefix: prefix }),
    ];
    await createUser({ emailPrefix: uniquePrefix('outro') });

    const response = await usersClient.listUsers({ q: prefix });

    expect(response.status).toBe(200);
    expectSchema(response, userPageSchema);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.body).toMatchObject({ page: 1, limit: 20, total: 3 });
    expect(response.body.data.map((user) => user.id)).toEqual(created.map((user) => user.id));
  });

  test('devolve página vazia quando nada corresponde ao filtro', async ({ usersClient }) => {
    const response = await usersClient.listUsers({ q: uniquePrefix('inexistente') });

    expect(response.status).toBe(200);
    expectSchema(response, userPageSchema);
    expect(response.body).toEqual({ data: [], page: 1, limit: 20, total: 0 });
  });

  test('busca por email sem diferenciar maiúsculas de minúsculas', async ({ usersClient, createUser }) => {
    const prefix = uniquePrefix('caixa');
    const user = await createUser({ emailPrefix: prefix });

    const response = await usersClient.listUsers({ q: prefix.toUpperCase() });

    expect(response.status).toBe(200);
    expectSchema(response, userPageSchema);
    expect(response.body.data.map((item) => item.id)).toEqual([user.id]);
  });

  test.describe('paginação', () => {
    const groupSize = 5;

    async function createGroup(createUser: (o: { emailPrefix: string }) => Promise<User>, prefix: string) {
      const users: User[] = [];
      for (let index = 0; index < groupSize; index += 1) {
        users.push(await createUser({ emailPrefix: prefix }));
      }
      return users;
    }

    test('divide o grupo em páginas e informa o total', async ({ usersClient, createUser }) => {
      const prefix = uniquePrefix('pag');
      const users = await createGroup(createUser, prefix);
      const ids = users.map((user) => user.id);

      const first = await usersClient.listUsers({ q: prefix, page: 1, limit: 2 });
      const second = await usersClient.listUsers({ q: prefix, page: 2, limit: 2 });
      const third = await usersClient.listUsers({ q: prefix, page: 3, limit: 2 });

      for (const response of [first, second, third]) {
        expect(response.status).toBe(200);
        expectSchema(response, userPageSchema);
        expect(response.body).toMatchObject({ limit: 2, total: groupSize });
      }
      expect([first.body.page, second.body.page, third.body.page]).toEqual([1, 2, 3]);
      expect(first.body.data.map((user) => user.id)).toEqual(ids.slice(0, 2));
      expect(second.body.data.map((user) => user.id)).toEqual(ids.slice(2, 4));
      expect(third.body.data.map((user) => user.id)).toEqual(ids.slice(4));
    });

    test('percorrer todas as páginas devolve cada usuário uma única vez', async ({ usersClient, createUser }) => {
      const prefix = uniquePrefix('pag');
      const users = await createGroup(createUser, prefix);

      const seen: string[] = [];
      for (let page = 1; page <= 3; page += 1) {
        const response = await usersClient.listUsers({ q: prefix, page, limit: 2 });
        seen.push(...response.body.data.map((user) => user.id));
      }

      expect(seen).toHaveLength(groupSize);
      expect(new Set(seen)).toEqual(new Set(users.map((user) => user.id)));
    });

    test('página além do fim devolve lista vazia mantendo o total', async ({ usersClient, createUser }) => {
      const prefix = uniquePrefix('pag');
      await createGroup(createUser, prefix);

      const response = await usersClient.listUsers({ q: prefix, page: 10, limit: 2 });

      expect(response.status).toBe(200);
      expectSchema(response, userPageSchema);
      expect(response.body).toEqual({ data: [], page: 10, limit: 2, total: groupSize });
    });
  });

  test('filtra por role dentro do grupo', async ({ usersClient, createUser }) => {
    const prefix = uniquePrefix('role');
    const admin = await createUser({ emailPrefix: prefix, role: 'admin' });
    await createUser({ emailPrefix: prefix, role: 'customer' });
    await createUser({ emailPrefix: prefix, role: 'customer' });

    const admins = await usersClient.listUsers({ q: prefix, role: 'admin' });
    const customers = await usersClient.listUsers({ q: prefix, role: 'customer' });

    expect(admins.body.total).toBe(1);
    expect(admins.body.data.map((user) => user.id)).toEqual([admin.id]);
    expect(customers.body.total).toBe(2);
    expect(customers.body.data.every((user) => user.role === 'customer')).toBe(true);
  });

  test('não lista usuário removido', async ({ usersClient, createUser }) => {
    const prefix = uniquePrefix('del');
    const keep = await createUser({ emailPrefix: prefix });
    const removed = await createUser({ emailPrefix: prefix });
    await usersClient.deleteUser(removed.id);

    const response = await usersClient.listUsers({ q: prefix });

    expect(response.body.total).toBe(1);
    expect(response.body.data.map((user) => user.id)).toEqual([keep.id]);
  });

  const invalidQueries = [
    { title: 'page igual a zero', query: { page: 0 }, field: 'page', message: 'deve estar entre 1 e 9007199254740991' },
    { title: 'page negativa', query: { page: -1 }, field: 'page', message: 'deve ser um número inteiro positivo' },
    { title: 'limit igual a zero', query: { limit: 0 }, field: 'limit', message: 'deve estar entre 1 e 100' },
    { title: 'limit acima do máximo', query: { limit: 101 }, field: 'limit', message: 'deve estar entre 1 e 100' },
    { title: 'limit não numérico', query: { limit: 'abc' }, field: 'limit', message: 'deve ser um número inteiro positivo' },
    { title: 'role inválida', query: { role: 'root' }, field: 'role', message: 'deve ser um destes valores: admin, customer' },
  ] as const;

  for (const { title, query, field, message } of invalidQueries) {
    test(`rejeita ${title}`, async ({ usersClient }) => {
      const response = await usersClient.listUsers(query as never);

      expect(response.status).toBe(400);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.details).toContainEqual({ field, message });
    });
  }
});
