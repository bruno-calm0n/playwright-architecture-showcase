import { uniqueEmail } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema, userSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

test.describe('Usuários: unicidade de email', { tag: '@regression' }, () => {
  test('rejeita criação com email já cadastrado (409 EMAIL_TAKEN)', async ({ usersClient, createUser }) => {
    const existing = await createUser();

    const response = await usersClient.createUser({ email: existing.email, name: 'Duplicado' });

    expect(response.status).toBe(409);
    expectSchema(response, errorSchema);
    expect(response.error?.code).toBe('EMAIL_TAKEN');
    expect(response.error?.message).toContain(existing.email);
    expect(response.headers['content-type']).toContain('application/json');
  });

  test('trata o email sem diferenciar maiúsculas de minúsculas', async ({ usersClient, createUser }) => {
    const existing = await createUser();

    const response = await usersClient.createUser({ email: existing.email.toUpperCase(), name: 'Duplicado' });

    expect(response.status).toBe(409);
    expectSchema(response, errorSchema);
    expect(response.error?.code).toBe('EMAIL_TAKEN');
  });

  test('o conflito não altera o usuário original', async ({ usersClient, createUser }) => {
    const existing = await createUser({ name: 'Original' });

    await usersClient.createUser({ email: existing.email, name: 'Impostor' });

    const found = await usersClient.getUser(existing.id);
    expect(found.body).toEqual(existing);
  });

  test('rejeita atualização para o email de outro usuário', async ({ usersClient, createUser }) => {
    const owner = await createUser();
    const other = await createUser();

    const response = await usersClient.updateUser(other.id, { email: owner.email });

    expect(response.status).toBe(409);
    expectSchema(response, errorSchema);
    expect(response.error?.code).toBe('EMAIL_TAKEN');

    const found = await usersClient.getUser(other.id);
    expect(found.body.email).toBe(other.email);
  });

  test('aceita reenviar o próprio email na atualização', async ({ usersClient, createUser }) => {
    const user = await createUser();

    const response = await usersClient.updateUser(user.id, { email: user.email, name: 'Mesmo Email' });

    expect(response.status).toBe(200);
    expectSchema(response, userSchema);
    expect(response.body).toMatchObject({ email: user.email, name: 'Mesmo Email' });
  });

  test('libera o email antigo depois que o usuário troca de email', async ({ usersClient, createUser }) => {
    const user = await createUser();
    await usersClient.updateUser(user.id, { email: uniqueEmail() });

    const reused = await createUser({ email: user.email });

    expect(reused.email).toBe(user.email);
  });
});
