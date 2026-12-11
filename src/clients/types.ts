/**
 * Tipos do contrato da API, do ponto de vista da suíte.
 * Espelham o que os serviços devolvem, sem importar código de `services/`.
 */

export type UserRole = 'admin' | 'customer';
export type OrderStatus = 'created' | 'paid' | 'cancelled';

export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  email: string;
  name: string;
  role?: UserRole;
}

export type UpdateUserInput = Partial<CreateUserInput>;

export interface ListUsersQuery {
  page?: number;
  limit?: number;
  role?: UserRole;
  q?: string;
}

export interface OrderItem {
  sku: string;
  qty: number;
  unitPrice: number;
}

export interface Order {
  id: string;
  userId: string;
  items: OrderItem[];
  total: number;
  status: OrderStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CreateOrderInput {
  userId: string;
  items: OrderItem[];
}

export interface ListOrdersQuery {
  page?: number;
  limit?: number;
  userId?: string;
  status?: OrderStatus;
}

export interface Page<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
}

export interface TokenRequest {
  clientId: string;
  clientSecret: string;
  ttlSeconds?: number;
}

export interface TokenResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
}

export interface FaultInput {
  userId: string;
  latencyMs?: number;
  status?: number;
}

export interface Fault {
  userId: string;
  latencyMs: number;
  status?: number;
}

export interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiError {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

export interface HealthResponse {
  status: string;
  service: string;
}
