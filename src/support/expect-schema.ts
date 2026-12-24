import { Ajv, type ErrorObject, type SchemaObject } from 'ajv';
import type { ApiResponse } from '../clients';
import { formats } from '../schemas';

/** `allErrors` lista todas as violações de uma vez; `verbose` inclui o valor recebido em cada erro. */
const ajv = new Ajv({ allErrors: true, verbose: true, formats });

const MAX_VALUE_LENGTH = 80;

/** Converte `/items/0/qty` em `items[0].qty`, a mesma notação de `error.details` na API. */
function toFieldPath(instancePath: string, property?: string): string {
  const segments = instancePath.split('/').slice(1);
  if (property !== undefined) segments.push(property);
  if (segments.length === 0) return 'corpo';
  return segments
    .map((segment) => (/^\d+$/.test(segment) ? `[${segment}]` : `.${segment}`))
    .join('')
    .replace(/^\./, '');
}

function preview(value: unknown): string {
  const text = JSON.stringify(value) ?? 'undefined';
  return text.length > MAX_VALUE_LENGTH ? `${text.slice(0, MAX_VALUE_LENGTH)}...` : text;
}

function describeRule({ keyword, params, message }: ErrorObject): string {
  switch (keyword) {
    case 'type':
      return `deve ser do tipo ${params.type}`;
    case 'enum':
      return `deve ser um destes valores: ${params.allowedValues.join(', ')}`;
    case 'format':
      return `deve estar no formato ${params.format}`;
    case 'minimum':
    case 'maximum':
      return `deve ser ${params.comparison} ${params.limit}`;
    case 'minLength':
      return `deve ter no mínimo ${params.limit} caracteres`;
    case 'maxLength':
      return `deve ter no máximo ${params.limit} caracteres`;
    case 'minItems':
      return `deve ter no mínimo ${params.limit} itens`;
    case 'maxItems':
      return `deve ter no máximo ${params.limit} itens`;
    default:
      // Palavra-chave ainda sem tradução: a mensagem do Ajv é melhor que nenhuma.
      return message ?? `violou a regra ${keyword}`;
  }
}

function describeViolation(error: ErrorObject): string {
  // Nestes dois casos o Ajv aponta para o objeto pai; o campo em questão vem em `params`.
  if (error.keyword === 'required') {
    return `${toFieldPath(error.instancePath, error.params.missingProperty)}: campo obrigatório ausente`;
  }
  if (error.keyword === 'additionalProperties') {
    return `${toFieldPath(error.instancePath, error.params.additionalProperty)}: campo fora do contrato`;
  }
  return `${toFieldPath(error.instancePath)}: ${describeRule(error)} (recebido: ${preview(error.data)})`;
}

/**
 * Falha o teste se o corpo da resposta não seguir o schema, listando todas as
 * violações com o caminho do campo, a regra e o valor recebido.
 */
export function expectSchema(response: ApiResponse<unknown>, schema: SchemaObject): void {
  // O Ajv guarda a função compilada por schema, então chamadas repetidas não recompilam.
  const validate = ajv.compile(schema);
  if (validate(response.body)) return;

  const violations = (validate.errors ?? []).map((error) => `  - ${describeViolation(error)}`);
  const error = new Error(
    [
      `Contrato violado: ${response.method} ${response.url} (status ${response.status}) não segue o schema "${schema.title}"`,
      ...violations,
    ].join('\n'),
  );
  // Remove este helper da pilha, para o relatório apontar a linha do spec.
  Error.captureStackTrace(error, expectSchema);
  throw error;
}
