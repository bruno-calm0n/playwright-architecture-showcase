import { BaseClient, type ApiResponse, type RequestOptions } from './base-client';
import type {
  CreateUserInput,
  Fault,
  FaultInput,
  HealthResponse,
  ListUsersQuery,
  Page,
  UpdateUserInput,
  User,
} from './types';

export class UsersClient extends BaseClient {
  health(options: RequestOptions = {}): Promise<ApiResponse<HealthResponse>> {
    return this.send('GET', '/health', options);
  }

  createUser(input: CreateUserInput, options: RequestOptions = {}): Promise<ApiResponse<User>> {
    return this.send('POST', '/users', { ...options, data: input });
  }

  getUser(id: string, options: RequestOptions = {}): Promise<ApiResponse<User>> {
    return this.send('GET', `/users/${encodeURIComponent(id)}`, options);
  }

  listUsers(query: ListUsersQuery = {}, options: RequestOptions = {}): Promise<ApiResponse<Page<User>>> {
    return this.send('GET', '/users', { ...options, query: { ...query } });
  }

  updateUser(id: string, changes: UpdateUserInput, options: RequestOptions = {}): Promise<ApiResponse<User>> {
    return this.send('PATCH', `/users/${encodeURIComponent(id)}`, { ...options, data: changes });
  }

  deleteUser(id: string, options: RequestOptions = {}): Promise<ApiResponse<undefined>> {
    return this.send('DELETE', `/users/${encodeURIComponent(id)}`, options);
  }

  /** Injeta latência e/ou status de erro no `GET /users/:id` de um único usuário. */
  injectFault(fault: FaultInput, options: RequestOptions = {}): Promise<ApiResponse<Fault>> {
    return this.send('POST', '/admin/faults', { ...options, data: fault });
  }

  clearFault(userId: string, options: RequestOptions = {}): Promise<ApiResponse<undefined>> {
    return this.send('DELETE', `/admin/faults/${encodeURIComponent(userId)}`, options);
  }
}
