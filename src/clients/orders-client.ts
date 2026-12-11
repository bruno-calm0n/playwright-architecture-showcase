import { BaseClient, type ApiResponse, type RequestOptions } from './base-client';
import type { CreateOrderInput, HealthResponse, ListOrdersQuery, Order, Page } from './types';

export interface CreateOrderOptions extends RequestOptions {
  /** Enviada no header `Idempotency-Key`. */
  idempotencyKey?: string;
}

export class OrdersClient extends BaseClient {
  health(options: RequestOptions = {}): Promise<ApiResponse<HealthResponse>> {
    return this.send('GET', '/health', options);
  }

  createOrder(input: CreateOrderInput, options: CreateOrderOptions = {}): Promise<ApiResponse<Order>> {
    const { idempotencyKey, ...rest } = options;
    const headers =
      idempotencyKey === undefined ? rest.headers : { ...rest.headers, 'idempotency-key': idempotencyKey };
    return this.send('POST', '/orders', { ...rest, ...(headers ? { headers } : {}), data: input });
  }

  getOrder(id: string, options: RequestOptions = {}): Promise<ApiResponse<Order>> {
    return this.send('GET', `/orders/${encodeURIComponent(id)}`, options);
  }

  listOrders(query: ListOrdersQuery = {}, options: RequestOptions = {}): Promise<ApiResponse<Page<Order>>> {
    return this.send('GET', '/orders', { ...options, query: { ...query } });
  }

  payOrder(id: string, options: RequestOptions = {}): Promise<ApiResponse<Order>> {
    return this.send('POST', `/orders/${encodeURIComponent(id)}/pay`, options);
  }

  cancelOrder(id: string, options: RequestOptions = {}): Promise<ApiResponse<Order>> {
    return this.send('POST', `/orders/${encodeURIComponent(id)}/cancel`, options);
  }
}
