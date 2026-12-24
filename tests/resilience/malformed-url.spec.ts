import { BaseClient, type ApiResponse } from '../../src/clients';
import { env } from '../../src/config/env';
import { expect, test } from '../../src/fixtures';
import { errorSchema } from '../../src/schemas';
import { expectCommonHeaders, expectSchema } from '../../src/support';

/** Os clients da suíte codificam os ids. Este envia o caminho como foi escrito. */
class RawPathClient extends BaseClient {
  get(path: string): Promise<ApiResponse<unknown>> {
    return this.send('GET', path);
  }
}

const services = [
  { name: 'users-service', url: env.usersUrl, resource: 'users' },
  { name: 'orders-service', url: env.ordersUrl, resource: 'orders' },
];

for (const { name, url, resource } of services) {
  test.describe(`Resiliência: URL malformada no ${name}`, { tag: '@regression' }, () => {
    const cases = [
      { title: 'escape percentual inválido', path: `/${resource}/%zz` },
      { title: 'escape percentual que não forma UTF-8', path: `/${resource}/%E0%A4%A` },
      // Resolve para o caminho `//`, que não é uma URL relativa válida.
      { title: 'caminho só com barras', path: './/' },
    ];

    for (const { title, path } of cases) {
      test(`${title} devolve 400 INVALID_URL, e não 500`, async ({ request, accessToken }) => {
        const response = await new RawPathClient(request, url, accessToken).get(path);

        expect(response.status).toBe(400);
        expectSchema(response, errorSchema);
        expectCommonHeaders(response);
        expect(response.error).toEqual({ code: 'INVALID_URL', message: 'A URL da requisição é inválida' });
      });
    }
  });
}
