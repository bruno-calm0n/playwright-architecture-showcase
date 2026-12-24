import { buildUser, uniqueEmail, uniqueId } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, userSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

test.describe('Usuários: CRUD', { tag: '@regression' }, () => {
  test('cria usuário com os dados informados', { tag: '@smoke' }, async ({ usersClient, createUser }) => {
    const input = buildUser({ name: 'Maria Souza', role: 'admin' });

    const created = await createUser(input);

    expect(created).toMatchObject({ email: input.email, name: 'Maria Souza', role: 'admin' });
    expect(created.updatedAt).toBe(created.createdAt);

    const found = await usersClient.getUser(created.id);
    expect(found.status).toBe(200);
    expectSchema(found, userSchema);
    expect(found.body).toEqual(created);
  });

  test('responde 201 com Location, content-type JSON e x-request-id', async ({ usersClient }) => {
    const response = await usersClient.createUser(buildUser());

    try {
      expect(response.status).toBe(201);
      expectSchema(response, userSchema);
      expect(response.headers['location']).toBe(`/users/${response.body.id}`);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.headers['x-request-id']).toBeTruthy();
    } finally {
      // Este teste cria o usuário direto pelo client para inspecionar a resposta crua.
      await usersClient.deleteUser(response.body.id);
    }
  });

  test('assume role customer quando a role não é informada', async ({ createUser }) => {
    const { role: _role, ...withoutRole } = buildUser();

    const created = await createUser(withoutRole);

    expect(created.role).toBe('customer');
  });

  test('normaliza email para minúsculas e remove espaços do nome', async ({ createUser }) => {
    const email = uniqueEmail('Mixed.Case');

    const created = await createUser({ email: email.toUpperCase(), name: '  Ana Lima  ' });

    expect(created.email).toBe(email);
    expect(created.name).toBe('Ana Lima');
  });

  test('devolve o mesmo x-request-id enviado pelo cliente', async ({ usersClient, createUser }) => {
    const user = await createUser();
    const requestId = uniqueId('req');

    const response = await usersClient.getUser(user.id, { headers: { 'x-request-id': requestId } });

    expect(response.status).toBe(200);
    expectSchema(response, userSchema);
    expect(response.headers['x-request-id']).toBe(requestId);
  });

  test('atualiza um campo sem alterar os demais e avança updatedAt', { tag: '@smoke' }, async ({ usersClient, createUser }) => {
    const user = await createUser({ name: 'Nome Antigo', role: 'customer' });

    const response = await usersClient.updateUser(user.id, { name: 'Nome Novo' });

    expect(response.status).toBe(200);
    expectSchema(response, userSchema);
    expect(response.body).toMatchObject({
      id: user.id,
      email: user.email,
      role: 'customer',
      name: 'Nome Novo',
      createdAt: user.createdAt,
    });
    expect(Date.parse(response.body.updatedAt)).toBeGreaterThanOrEqual(Date.parse(user.updatedAt));

    const found = await usersClient.getUser(user.id);
    expect(found.body).toEqual(response.body);
  });

  test('atualiza email e role em uma única chamada', async ({ usersClient, createUser }) => {
    const user = await createUser({ role: 'customer' });
    const newEmail = uniqueEmail();

    const response = await usersClient.updateUser(user.id, { email: newEmail, role: 'admin' });

    expect(response.status).toBe(200);
    expectSchema(response, userSchema);
    expect(response.body).toMatchObject({ id: user.id, email: newEmail, role: 'admin' });
  });

  test('remove usuário e passa a responder 404 nele', { tag: '@smoke' }, async ({ usersClient, createUser }) => {
    const user = await createUser();

    const deleted = await usersClient.deleteUser(user.id);
    expect(deleted.status).toBe(204);
    expect(deleted.rawBody).toBe('');

    const found = await usersClient.getUser(user.id);
    expect(found.status).toBe(404);
    expectSchema(found, errorSchema);
    expect(found.error?.code).toBe('USER_NOT_FOUND');
  });

  test('libera o email de um usuário removido para novo cadastro', async ({ usersClient, createUser }) => {
    const user = await createUser();
    await usersClient.deleteUser(user.id);

    const recreated = await createUser({ email: user.email });

    expect(recreated.email).toBe(user.email);
    expect(recreated.id).not.toBe(user.id);
  });

  test.describe('usuário inexistente', () => {
    const missingId = '00000000-0000-4000-8000-000000000000';

    test('GET devolve 404 USER_NOT_FOUND no formato padrão de erro', async ({ usersClient }) => {
      const response = await usersClient.getUser(missingId);

      expect(response.status).toBe(404);
      expectSchema(response, errorSchema);
      expect(response.error).toMatchObject({ code: 'USER_NOT_FOUND' });
      expect(response.error?.message).toContain(missingId);
      expect(response.headers['x-request-id']).toBeTruthy();
    });

    test('PATCH devolve 404 USER_NOT_FOUND', async ({ usersClient }) => {
      const response = await usersClient.updateUser(missingId, { name: 'Qualquer' });

      expect(response.status).toBe(404);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('USER_NOT_FOUND');
    });

    test('DELETE devolve 404 USER_NOT_FOUND', async ({ usersClient }) => {
      const response = await usersClient.deleteUser(missingId);

      expect(response.status).toBe(404);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('USER_NOT_FOUND');
    });
  });
});
