import { test } from '@playwright/test';
import type { ApiResponse } from '../clients';
import { env } from '../config/env';

function scaled(budgetMs: number): number {
  return Math.round(budgetMs * env.perfBudgetFactor);
}

/**
 * Orçamentos de tempo de resposta, em milissegundos, por tipo de operação.
 *
 * São folgados de propósito: os serviços locais respondem em poucos milissegundos, e o
 * objetivo é pegar regressões grosseiras (espera indevida, chamada em laço), sem falhar
 * por oscilação de um runner compartilhado. Não servem como medida de capacidade.
 * Em um ambiente mais lento, PERF_BUDGET_FACTOR multiplica todos eles.
 */
export const budgets = {
  read: scaled(300),
  write: scaled(300),
  /** Operação que depende de uma chamada a outro serviço. */
  crossService: scaled(600),
} as const;

/** Descartadas: pagam abertura de conexão e compilação do código no primeiro uso. */
const WARMUP_CALLS = 2;
/** Com 7 amostras, a mediana suporta até 3 picos isolados. */
const SAMPLE_COUNT = 7;

/**
 * Repete a chamada e devolve as respostas medidas, já sem o aquecimento.
 * As chamadas são sequenciais, para uma não disputar recursos com a outra.
 * `call` deve conferir o status: um erro rápido não pode passar por resposta rápida.
 */
export async function collectSamples<T>(call: () => Promise<ApiResponse<T>>): Promise<ApiResponse<T>[]> {
  for (let i = 0; i < WARMUP_CALLS; i++) await call();

  const samples: ApiResponse<T>[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i++) samples.push(await call());
  return samples;
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const central = sorted.length % 2 === 0 ? sorted.slice(middle - 1, middle + 1) : sorted.slice(middle, middle + 1);
  return central.reduce((sum, value) => sum + value, 0) / central.length;
}

/**
 * Falha o teste se a mediana das amostras passar do orçamento. A mediana ignora picos
 * isolados (coleta de lixo, CPU disputada), que derrubariam uma média ou um máximo.
 * O tempo medido também vai para o relatório, para a folga ser visível quando o teste passa.
 */
export function expectWithinBudget(samples: readonly ApiResponse<unknown>[], budgetMs: number): void {
  const [first] = samples;
  if (!first) throw new Error('Nenhuma amostra para comparar com o orçamento de tempo');

  const durations = samples.map(({ durationMs }) => durationMs);
  const median = medianOf(durations);
  const target = `${first.method} ${first.url}`;

  test.info().annotations.push({
    type: 'tempo de resposta',
    description: `${target}: mediana de ${median.toFixed(1)} ms para um orçamento de ${budgetMs} ms`,
  });
  if (median <= budgetMs) return;

  const error = new Error(
    [
      `Orçamento de tempo excedido: ${target}`,
      `  - medido: ${median.toFixed(1)} ms (mediana de ${samples.length} amostras)`,
      `  - orçamento: ${budgetMs} ms`,
      `  - amostras em ms: ${durations.map((duration) => duration.toFixed(1)).join(', ')}`,
    ].join('\n'),
  );
  // Remove este helper da pilha, para o relatório apontar a linha do spec.
  Error.captureStackTrace(error, expectWithinBudget);
  throw error;
}
