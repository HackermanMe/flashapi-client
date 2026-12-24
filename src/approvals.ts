import type { HttpClient } from './http.js';
import type { PendingApproval } from './types.js';

/** What an AI agent asked to do and a person must confirm. The token is in the `approval_url` the agent received. */
export class Approvals {
  constructor(private readonly http: HttpClient) {}

  /** What is asked, to show before the question. */
  async get(token: string, signal?: AbortSignal): Promise<PendingApproval> {
    const response = await this.http.request<{ data: PendingApproval }>({
      method: 'GET', path: 'mcp/approvals', params: { token }, signal,
    });
    return response.data.data;
  }

  /** Does it, with the rights of the signed-in user. To refuse, do nothing. */
  async approve(token: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
    const response = await this.http.request<{ data: Record<string, unknown> }>({
      method: 'POST', path: 'mcp/approvals', body: { token }, signal,
    });
    return response.data.data;
  }
}
