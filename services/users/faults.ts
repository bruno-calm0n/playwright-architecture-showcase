/**
 * Injeção de falhas para testes de resiliência.
 *
 * Cada falha é escopada por `userId` e afeta apenas `GET /users/:id` daquele
 * usuário. Assim, testes em paralelo não interferem uns nos outros.
 */
import { setTimeout as delay } from 'node:timers/promises';
import { HttpError } from '../shared/errors';
import { readInteger, readString, requireObjectBody, Validator } from '../shared/validation';

export const MAX_FAULT_LATENCY_MS = 30_000;

export interface Fault {
  readonly userId: string;
  readonly latencyMs: number;
  /** Status de erro a devolver depois da latência. Ausente: responde normalmente. */
  readonly status?: number;
}

export function parseFault(body: unknown): Fault {
  const input = requireObjectBody(body);
  const v = new Validator();
  v.rejectUnknownFields(input, ['userId', 'latencyMs', 'status']);
  const userId = readString(v, input, 'userId', { required: true, maxLength: 64 });
  const latencyMs = readInteger(v, input, 'latencyMs', { required: false, min: 0, max: MAX_FAULT_LATENCY_MS });
  const status = readInteger(v, input, 'status', { required: false, min: 400, max: 599 });
  if (input.latencyMs === undefined && input.status === undefined) {
    v.add('latencyMs', 'informe latencyMs, status ou ambos');
  }
  v.throwIfInvalid();
  return {
    userId: userId ?? '',
    latencyMs: latencyMs ?? 0,
    ...(status === undefined ? {} : { status }),
  };
}

export class FaultRegistry {
  private readonly faults = new Map<string, Fault>();

  set(fault: Fault): void {
    this.faults.set(fault.userId, fault);
  }

  /** Remove a falha. Idempotente: devolve se havia algo a remover. */
  clear(userId: string): boolean {
    return this.faults.delete(userId);
  }

  /** Aplica a falha registrada para o usuário, se houver. */
  async apply(userId: string): Promise<void> {
    const fault = this.faults.get(userId);
    if (!fault) return;
    if (fault.latencyMs > 0) await delay(fault.latencyMs);
    if (fault.status !== undefined) {
      throw new HttpError(fault.status, 'INJECTED_FAULT', `Falha injetada com status ${fault.status}`);
    }
  }
}
