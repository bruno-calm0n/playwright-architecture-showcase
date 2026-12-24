import type { JSONSchemaType, SchemaObject } from 'ajv';

type OptionalKeys<T> = { [K in keyof T]-?: object extends Pick<T, K> ? K : never }[keyof T];

declare const schemaType: unique symbol;

/**
 * Schema de objeto ligado ao tipo `T`. A marca existe só no typecheck e é
 * obrigatória, para que um schema comum não seja aceito no lugar deste.
 */
export type ObjectSchema<T> = SchemaObject & { readonly [schemaType]: T };

type PropertySchemas<T> = { [K in keyof T]-?: JSONSchemaType<T[K]> | ObjectSchema<T[K]> };

/**
 * Monta um schema de objeto fechado, com typecheck contra `T`.
 *
 * Complementa o `JSONSchemaType` do Ajv, que obriga campos opcionais a aceitar
 * `null`. Aqui, campo opcional pode faltar, mas não pode vir nulo. Todos os
 * campos são obrigatórios, exceto os listados em `optional`.
 */
export function objectSchema<T>(
  properties: PropertySchemas<T>,
  options: { title?: string; optional?: readonly OptionalKeys<T>[] } = {},
): ObjectSchema<T> {
  const { title, optional = [] } = options;
  const optionalNames: readonly PropertyKey[] = optional;
  const schema: SchemaObject = {
    ...(title === undefined ? {} : { title }),
    type: 'object',
    additionalProperties: false,
    required: Object.keys(properties).filter((name) => !optionalNames.includes(name)),
    properties,
  };
  return schema as ObjectSchema<T>;
}
