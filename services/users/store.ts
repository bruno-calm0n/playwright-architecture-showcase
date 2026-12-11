import { randomUUID } from 'node:crypto';

export const USER_ROLES = ['admin', 'customer'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface User {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NewUser {
  readonly email: string;
  readonly name: string;
  readonly role: UserRole;
}

export type UserChanges = Partial<NewUser>;

export interface UserFilter {
  readonly role?: UserRole;
  /** Trecho do email, sem diferenciar maiúsculas. */
  readonly q?: string;
}

/** Armazenamento em memória. Map preserva a ordem de inserção, o que deixa a listagem estável. */
export class UsersStore {
  private readonly users = new Map<string, User>();

  create(input: NewUser): User {
    const now = new Date().toISOString();
    const user: User = { id: randomUUID(), ...input, createdAt: now, updatedAt: now };
    this.users.set(user.id, user);
    return user;
  }

  get(id: string): User | undefined {
    return this.users.get(id);
  }

  findByEmail(email: string): User | undefined {
    for (const user of this.users.values()) {
      if (user.email === email) return user;
    }
    return undefined;
  }

  list(filter: UserFilter): User[] {
    const q = filter.q?.toLowerCase();
    return [...this.users.values()].filter(
      (user) => (!filter.role || user.role === filter.role) && (!q || user.email.includes(q)),
    );
  }

  update(id: string, changes: UserChanges): User | undefined {
    const current = this.users.get(id);
    if (!current) return undefined;
    const updated: User = { ...current, ...changes, updatedAt: new Date().toISOString() };
    this.users.set(id, updated);
    return updated;
  }

  delete(id: string): boolean {
    return this.users.delete(id);
  }
}
