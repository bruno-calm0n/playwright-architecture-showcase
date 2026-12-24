import type { ApiResponse } from '../../src/clients';
import { expect, test } from '../../src/fixtures';
import { collectSamples, expectWithinBudget } from '../../src/support';

/** Resposta montada em memória: estes testes verificam os helpers, e não os serviços. */
function responseIn(durationMs: number): ApiResponse<unknown> {
  return {
    method: 'GET',
    url: 'http://localhost/recurso',
    status: 200,
    ok: true,
    headers: {},
    body: undefined,
    error: undefined,
    rawBody: '',
    durationMs,
  };
}

test.describe('Suporte: tempo de resposta', () => {
  test('aceita mediana igual ao orçamento e ignora picos isolados', () => {
    const samples = [5000, 100, 90, 3000, 80].map(responseIn);

    expect(() => expectWithinBudget(samples, 100)).not.toThrow();
  });

  test('usa a média dos dois valores centrais quando o número de amostras é par', () => {
    const samples = [10, 40, 20, 1000].map(responseIn);

    expect(() => expectWithinBudget(samples, 30)).not.toThrow();
    expect(() => expectWithinBudget(samples, 29)).toThrow('medido: 30.0 ms');
  });

  test('informa requisição, tempo medido, orçamento e amostras na mensagem', () => {
    const samples = [350, 10, 420.55].map(responseIn);

    expect(() => expectWithinBudget(samples, 300)).toThrow(
      [
        'Orçamento de tempo excedido: GET http://localhost/recurso',
        '  - medido: 350.0 ms (mediana de 3 amostras)',
        '  - orçamento: 300 ms',
        '  - amostras em ms: 350.0, 10.0, 420.6',
      ].join('\n'),
    );
  });

  test('rejeita lista de amostras vazia em vez de passar sem medir', () => {
    expect(() => expectWithinBudget([], 300)).toThrow('Nenhuma amostra');
  });

  test('descarta o aquecimento e coleta as amostras em sequência', async () => {
    let calls = 0;
    let running = 0;
    let maxRunning = 0;

    const samples = await collectSamples(async () => {
      maxRunning = Math.max(maxRunning, ++running);
      await Promise.resolve();
      running--;
      return responseIn(++calls);
    });

    expect(samples.map(({ durationMs }) => durationMs)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(maxRunning).toBe(1);
  });
});
