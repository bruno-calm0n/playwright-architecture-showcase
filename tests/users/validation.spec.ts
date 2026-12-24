import type { CreateUserInput } from '../../src/clients';
import { buildUser, uniqueEmail } from '../../src/factories';
import { expect, test } from '../../src/fixtures';
import { errorSchema } from '../../src/schemas';
import { expectSchema } from '../../src/support';

interface InvalidCase {
  readonly title: string;
  readonly payload: unknown;
  /** Campo que deve aparecer em `error.details`. */
  readonly field: string;
  readonly message: string;
}

const tooLong = (size: number) => 'a'.repeat(size);

const invalidCreations: readonly InvalidCase[] = [
  { title: 'email ausente', payload: { name: 'Sem Email' }, field: 'email', message: 'campo obrigatório' },
  { title: 'nome ausente', payload: { email: uniqueEmail() }, field: 'name', message: 'campo obrigatório' },
  { title: 'email sem arroba', payload: { email: 'semarroba.com', name: 'Teste' }, field: 'email', message: 'formato de email inválido' },
  { title: 'email sem domínio', payload: { email: 'fulano@', name: 'Teste' }, field: 'email', message: 'formato de email inválido' },
  { title: 'email com espaço', payload: { email: 'fu lano@example.test', name: 'Teste' }, field: 'email', message: 'formato de email inválido' },
  { title: 'email vazio', payload: { email: '   ', name: 'Teste' }, field: 'email', message: 'não pode ser vazio' },
  { title: 'email numérico', payload: { email: 123, name: 'Teste' }, field: 'email', message: 'deve ser uma string' },
  { title: 'email acima de 254 caracteres', payload: { email: `${tooLong(250)}@e.test`, name: 'Teste' }, field: 'email', message: 'deve ter no máximo 254 caracteres' },
  { title: 'nome vazio', payload: { email: uniqueEmail(), name: '   ' }, field: 'name', message: 'não pode ser vazio' },
  { title: 'nome numérico', payload: { email: uniqueEmail(), name: 42 }, field: 'name', message: 'deve ser uma string' },
  { title: 'nome acima de 100 caracteres', payload: { email: uniqueEmail(), name: tooLong(101) }, field: 'name', message: 'deve ter no máximo 100 caracteres' },
  { title: 'role fora da lista', payload: { email: uniqueEmail(), name: 'Teste', role: 'superuser' }, field: 'role', message: 'deve ser um destes valores: admin, customer' },
  { title: 'role nula', payload: { email: uniqueEmail(), name: 'Teste', role: null }, field: 'role', message: 'deve ser um destes valores: admin, customer' },
  { title: 'campo desconhecido', payload: { email: uniqueEmail(), name: 'Teste', admin: true }, field: 'admin', message: 'campo não permitido' },
];

test.describe('Usuários: validação na criação', { tag: '@regression' }, () => {
  for (const { title, payload, field, message } of invalidCreations) {
    test(`rejeita ${title}`, async ({ usersClient }) => {
      const response = await usersClient.createUser(payload as CreateUserInput);

      expect(response.status).toBe(400);
      expectSchema(response, errorSchema);
      expect(response.headers['content-type']).toContain('application/json');
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.details).toContainEqual({ field, message });
    });
  }

  test('acumula todos os erros de validação em uma única resposta', async ({ usersClient }) => {
    const response = await usersClient.createUser({ email: 'invalido', name: '', role: 'x' } as unknown as CreateUserInput);

    expect(response.status).toBe(400);
    expectSchema(response, errorSchema);
    const fields = response.error?.details?.map((detail) => detail.field).sort();
    expect(fields).toEqual(['email', 'name', 'role']);
  });

  for (const [title, body] of [
    ['array', []],
    ['número', 7],
    ['nulo', null],
  ] as const) {
    test(`rejeita corpo que é ${title} em vez de objeto`, async ({ usersClient }) => {
      const response = await usersClient.createUser(body as unknown as CreateUserInput);

      expect(response.status).toBe(400);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.details).toContainEqual({ field: 'body', message: 'deve ser um objeto JSON' });
    });
  }

  test('rejeita corpo JSON que é uma string em vez de objeto', async ({ usersClient }) => {
    // String crua seria enviada como text/plain (415); o content-type explícito mantém o corpo como JSON.
    const response = await usersClient.createUser(JSON.stringify('texto') as unknown as CreateUserInput, {
      headers: { 'content-type': 'application/json' },
    });

    expect(response.status).toBe(400);
    expectSchema(response, errorSchema);
    expect(response.error?.details).toContainEqual({ field: 'body', message: 'deve ser um objeto JSON' });
  });

  test('aceita nome e email nos limites máximos', async ({ createUser }) => {
    const email = `${tooLong(60)}.${uniqueEmail()}`;
    expect(email.length).toBeLessThanOrEqual(254);

    const created = await createUser({ ...buildUser(), email, name: tooLong(100) });

    expect(created.name).toHaveLength(100);
  });
});

const invalidUpdates: readonly InvalidCase[] = [
  { title: 'email em formato inválido', payload: { email: 'invalido' }, field: 'email', message: 'formato de email inválido' },
  { title: 'nome vazio', payload: { name: '' }, field: 'name', message: 'não pode ser vazio' },
  { title: 'role fora da lista', payload: { role: 'root' }, field: 'role', message: 'deve ser um destes valores: admin, customer' },
  { title: 'campo desconhecido', payload: { id: 'outro-id' }, field: 'id', message: 'campo não permitido' },
  { title: 'objeto vazio', payload: {}, field: 'body', message: 'informe ao menos um destes campos: email, name, role' },
];

test.describe('Usuários: validação na atualização', { tag: '@regression' }, () => {
  for (const { title, payload, field, message } of invalidUpdates) {
    test(`rejeita ${title}`, async ({ usersClient, createUser }) => {
      const user = await createUser();

      const response = await usersClient.updateUser(user.id, payload as Partial<CreateUserInput>);

      expect(response.status).toBe(400);
      expectSchema(response, errorSchema);
      expect(response.error?.code).toBe('VALIDATION_ERROR');
      expect(response.error?.details).toContainEqual({ field, message });

      // Atualização inválida não pode alterar o recurso.
      const found = await usersClient.getUser(user.id);
      expect(found.body).toEqual(user);
    });
  }
});
