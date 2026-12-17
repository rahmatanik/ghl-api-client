export const BASE_URL = "https://services.leadconnectorhq.com";
export const API_VERSION = "2021-07-28";

export type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export interface ClientOptions {
  /** Private Integration token or OAuth access token. */
  token: string;
  locationId: string;
  baseUrl?: string;
  version?: string;
  maxRetries?: number;
  fetch?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
}

export interface Contact {
  id: string;
  locationId: string;
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  tags?: string[];
  customFields?: { id: string; value: unknown }[];
  [key: string]: unknown;
}

export interface ContactInput {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  name?: string;
  tags?: string[];
  source?: string;
  customFields?: { id: string; field_value: unknown }[];
  [key: string]: unknown;
}

export interface OpportunityInput {
  pipelineId: string;
  pipelineStageId: string;
  contactId: string;
  name: string;
  status?: "open" | "won" | "lost" | "abandoned";
  monetaryValue?: number;
  assignedTo?: string;
}

export class GhlError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown) {
    const msg = typeof body === "object" && body && "message" in body ? String((body as { message: unknown }).message) : `HTTP ${status}`;
    super(`HighLevel API error ${status}: ${msg}`);
    this.name = "GhlError";
    this.status = status;
    this.body = body;
  }
}

type Resolved = Required<Omit<ClientOptions, "fetch" | "sleep">> & { fetch: FetchLike; sleep: (ms: number) => Promise<void> };

export class HighLevelClient {
  private opts: Resolved;

  constructor(options: ClientOptions) {
    if (!options.token) throw new Error("token is required");
    this.opts = {
      baseUrl: BASE_URL,
      version: API_VERSION,
      maxRetries: 3,
      fetch: options.fetch ?? (globalThis.fetch as unknown as FetchLike),
      sleep: options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      ...options,
    } as Resolved;
  }

  get locationId(): string {
    return this.opts.locationId;
  }

  /** Low-level request with auth headers, JSON handling and 429/5xx retry. */
  async request<T = unknown>(method: string, path: string, opts: { query?: Record<string, string | number | undefined>; body?: unknown } = {}): Promise<T> {
    const url = new URL(path, this.opts.baseUrl);
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.opts.token}`,
      Version: this.opts.version,
      Accept: "application/json",
    };
    let body: string | undefined;
    if (opts.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(opts.body);
    }
    for (let attempt = 0; ; attempt++) {
      const res = await this.opts.fetch(url.toString(), { method, headers, body });
      const text = await res.text();
      const data = text ? safeJson(text) : undefined;
      if ((res.status === 429 || res.status >= 500) && attempt < this.opts.maxRetries) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await this.opts.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt);
        continue;
      }
      if (res.status >= 400) throw new GhlError(res.status, data);
      return data as T;
    }
  }

  // ----------------------------------------------------------- contacts
  async getContact(id: string): Promise<Contact> {
    return (await this.request<{ contact: Contact }>("GET", `/contacts/${id}`)).contact;
  }

  async createContact(input: ContactInput): Promise<Contact> {
    return (await this.request<{ contact: Contact }>("POST", "/contacts/", { body: { ...input, locationId: this.locationId } })).contact;
  }

  async updateContact(id: string, input: Partial<ContactInput>): Promise<Contact> {
    return (await this.request<{ contact: Contact }>("PUT", `/contacts/${id}`, { body: input })).contact;
  }

  /** Create or update by email/phone according to the location's duplicate settings. */
  async upsertContact(input: ContactInput): Promise<{ contact: Contact; new: boolean }> {
    return this.request("POST", "/contacts/upsert", { body: { ...input, locationId: this.locationId } });
  }

  async deleteContact(id: string): Promise<void> {
    await this.request("DELETE", `/contacts/${id}`);
  }

  async addTags(contactId: string, tags: string[]): Promise<string[]> {
    return (await this.request<{ tags: string[] }>("POST", `/contacts/${contactId}/tags`, { body: { tags } })).tags;
  }

  async removeTags(contactId: string, tags: string[]): Promise<string[]> {
    return (await this.request<{ tags: string[] }>("DELETE", `/contacts/${contactId}/tags`, { body: { tags } })).tags;
  }

  // ------------------------------------------------------ opportunities
  async createOpportunity(input: OpportunityInput): Promise<{ id: string; [k: string]: unknown }> {
    const res = await this.request<{ opportunity: { id: string } }>("POST", "/opportunities/", {
      body: { status: "open", ...input, locationId: this.locationId },
    });
    return res.opportunity;
  }

  async updateOpportunityStatus(id: string, status: OpportunityInput["status"]): Promise<unknown> {
    return this.request("PUT", `/opportunities/${id}/status`, { body: { status } });
  }

  async searchOpportunities(query: { pipeline_id?: string; pipeline_stage_id?: string; contact_id?: string; status?: string; q?: string; limit?: number; page?: number } = {}): Promise<unknown> {
    return this.request("GET", "/opportunities/search", { query: { location_id: this.locationId, ...query } });
  }
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text); } catch { return text; }
}
