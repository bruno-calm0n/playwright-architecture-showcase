import type { CreateUserInput } from '../clients/types';
import { uniqueEmail } from './unique';

export interface BuildUserOptions extends Partial<CreateUserInput> {
  /** Prefixo do email, para isolar o grupo em buscas com `q`. */
  emailPrefix?: string;
}

/** Monta um payload válido de criação de usuário, com email único. */
export function buildUser(options: BuildUserOptions = {}): CreateUserInput {
  const { emailPrefix, ...overrides } = options;
  return {
    email: uniqueEmail(emailPrefix),
    name: 'Usuário de Teste',
    role: 'customer',
    ...overrides,
  };
}
