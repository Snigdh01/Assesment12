import type {
  Analytics,
  Appeal,
  AuditEntry,
  AuthResponse,
  Claim,
  Customer,
  DashboardSummary,
  Endorsement,
  Paginated,
  Policy,
  Product,
  Quote,
  Renewal,
  ReportSummary,
  Settlement,
  StaffUser,
  Tokens,
  User
} from "./types";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "http://localhost:4000/api/v1";

const TOKEN_KEY = "insurecore.tokens";
const USER_KEY = "insurecore.user";

export class ApiError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function readTokens(): Tokens | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TOKEN_KEY);
    return raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    return null;
  }
}

export function readUser(): User | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function saveSession(user: User, tokens: Tokens): void {
  window.localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens));
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession(): void {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
  headers?: Record<string, string>;
  raw?: boolean;
}

let refreshPromise: Promise<Tokens | null> | null = null;

async function refreshTokens(): Promise<Tokens | null> {
  const tokens = readTokens();
  if (!tokens?.refreshToken) return null;
  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ refreshToken: tokens.refreshToken })
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as { data: AuthResponse };
    saveSession(payload.data.user, payload.data.tokens);
    return payload.data.tokens;
  } catch {
    return null;
  }
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const doFetch = (token: string | null) =>
    fetch(`${API_BASE}${path}`, {
      method: options.method ?? "GET",
      headers: {
        ...(options.body !== undefined ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {})
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: "no-store"
    });

  let token = options.token !== undefined ? options.token : readTokens()?.accessToken ?? null;
  let response = await doFetch(token);

  if (response.status === 401 && options.token === undefined && readTokens()?.refreshToken) {
    refreshPromise = refreshPromise ?? refreshTokens().finally(() => {
      refreshPromise = null;
    });
    const refreshed = await refreshPromise;
    if (refreshed) {
      token = refreshed.accessToken;
      response = await doFetch(token);
    }
  }

  if (options.raw) {
    if (!response.ok) throw new ApiError(response.status, `Request failed (${response.status})`);
    return (await response.blob()) as unknown as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }

  if (!response.ok) {
    const error = (payload as { error?: { code?: string; message?: string; details?: unknown } })?.error;
    throw new ApiError(
      response.status,
      error?.message ?? `Request failed (${response.status})`,
      error?.code,
      error?.details
    );
  }

  if (payload && typeof payload === "object" && "data" in payload) {
    return (payload as { data: T }).data;
  }
  return payload as T;
}

export const authApi = {
  login: (email: string, password: string) =>
    apiRequest<AuthResponse>("/auth/login", { method: "POST", body: { email, password }, token: null }),
  register: (input: { email: string; password: string; fullName: string; phone?: string }) =>
    apiRequest<AuthResponse>("/auth/register", { method: "POST", body: input, token: null }),
  me: () => apiRequest<User>("/auth/me"),
  logout: (refreshToken: string) => apiRequest<{ loggedOut: boolean }>("/auth/logout", { method: "POST", body: { refreshToken } })
};

export const productsApi = {
  list: () => apiRequest<Product[]>("/products"),
  get: (id: string) => apiRequest<Product>(`/products/${encodeURIComponent(id)}`),
  create: (body: Record<string, unknown>) => apiRequest<Product>("/products", { method: "POST", body }),
  update: (id: string, body: Record<string, unknown>) =>
    apiRequest<Product>(`/products/${encodeURIComponent(id)}`, { method: "PATCH", body })
};

export const quotesApi = {
  list: (query?: string) => apiRequest<Paginated<Quote>>(`/quotes${query ? `?${query}` : ""}`),
  get: (id: string) => apiRequest<Quote>(`/quotes/${encodeURIComponent(id)}`),
  create: (body: unknown) => apiRequest<Quote>("/quotes", { method: "POST", body }),
  underwrite: (id: string, body: { decision: string; notes?: string }) =>
    apiRequest<Quote>(`/quotes/${encodeURIComponent(id)}/underwriting`, { method: "POST", body }),
  accept: (id: string) => apiRequest<{ policy: Policy; quote: Quote }>(`/quotes/${encodeURIComponent(id)}/accept`, { method: "POST" }),
  decline: (id: string) => apiRequest<Quote>(`/quotes/${encodeURIComponent(id)}/decline`, { method: "POST" })
};

export const policiesApi = {
  list: (query?: string) => apiRequest<Paginated<Policy>>(`/policies${query ? `?${query}` : ""}`),
  get: (id: string) => apiRequest<Policy>(`/policies/${encodeURIComponent(id)}`),
  endorsements: (id: string) => apiRequest<Endorsement[]>(`/policies/${encodeURIComponent(id)}/endorsements`),
  requestEndorsement: (id: string, body: unknown) =>
    apiRequest<Endorsement>(`/policies/${encodeURIComponent(id)}/endorsements`, { method: "POST", body }),
  decideEndorsement: (id: string, body: { decision: string; notes?: string }) =>
    apiRequest<{ id: string; status: string }>(`/policies/endorsements/${encodeURIComponent(id)}/decision`, { method: "POST", body }),
  renewals: (id: string) => apiRequest<Renewal[]>(`/policies/${encodeURIComponent(id)}/renewals`),
  offerRenewal: (id: string) => apiRequest<Renewal>(`/policies/${encodeURIComponent(id)}/renewals`, { method: "POST", body: {} }),
  acceptRenewal: (id: string) => apiRequest<Policy>(`/policies/renewals/${encodeURIComponent(id)}/accept`, { method: "POST" })
};

export interface ClaimInput {
  policyId: string;
  incidentDate: string;
  claimType: string;
  description: string;
  amountClaimedCents: number;
  coverageCode?: string;
  documents?: Array<{ fileName: string; mimeType: string; category: string; contentBase64: string }>;
}

export const claimsApi = {
  list: (query?: string) => apiRequest<Paginated<Claim>>(`/claims${query ? `?${query}` : ""}`),
  get: (id: string) => apiRequest<Claim>(`/claims/${encodeURIComponent(id)}`),
  create: (body: ClaimInput) =>
    apiRequest<Claim>("/claims", {
      method: "POST",
      body,
      headers: { "idempotency-key": `web-${crypto.randomUUID()}` }
    }),
  addDocument: (id: string, doc: { fileName: string; mimeType: string; category: string; contentBase64: string }) =>
    apiRequest<{ id: string; claimStatus: string; sha256: string }>(`/claims/${encodeURIComponent(id)}/documents`, { method: "POST", body: doc }),
  assess: (id: string, body: { findings: string; coverageEligible: boolean; recommendedAmountCents: number; exclusions?: string[] }) =>
    apiRequest<{ id: string }>(`/claims/${encodeURIComponent(id)}/assess`, { method: "POST", body }),
  decide: (id: string, body: { decision: string; approvedAmountCents?: number; notes: string }) =>
    apiRequest<Claim>(`/claims/${encodeURIComponent(id)}/decision`, { method: "POST", body }),
  withdraw: (id: string) => apiRequest<Claim>(`/claims/${encodeURIComponent(id)}/withdraw`, { method: "POST" }),
  appeal: (id: string, reason: string) =>
    apiRequest<Claim>(`/claims/${encodeURIComponent(id)}/appeals`, { method: "POST", body: { reason } }),
  decideAppeal: (id: string, body: { decision: string; notes: string; approvedAmountCents?: number }) =>
    apiRequest<Claim>(`/claims/appeals/${encodeURIComponent(id)}/decision`, { method: "POST", body }),
  settle: (id: string, body: { amountCents?: number; note?: string }) =>
    apiRequest<Claim>(`/claims/${encodeURIComponent(id)}/settlement`, {
      method: "POST",
      body,
      headers: { "idempotency-key": `settle-${crypto.randomUUID()}` }
    }),
  downloadDocument: (documentId: string) =>
    apiRequest<Blob>(`/claims/documents/${encodeURIComponent(documentId)}/download`, { raw: true })
};

export const appealsApi = {
  list: () => apiRequest<Appeal[]>("/claims/appeals/list")
};

export const settlementsApi = {
  list: () => apiRequest<Settlement[]>("/claims/settlements/list")
};

export const reportsApi = {
  summary: () => apiRequest<ReportSummary>("/reports/summary"),
  analytics: () => apiRequest<Analytics>("/reports/analytics"),
  underwriting: () =>
    apiRequest<{
      referrals: Array<{ id: string; quoteNumber: string; riskScore: number; customerName: string; underwritingStatus: string }>;
      riskDistribution: Record<string, number>;
    }>("/reports/underwriting")
};

export const adminApi = {
  customers: () => apiRequest<Customer[]>("/admin/customers"),
  users: () => apiRequest<StaffUser[]>("/admin/users"),
  setUserStatus: (id: string, status: "active" | "suspended") =>
    apiRequest<{ id: string; status: string }>(`/admin/users/${encodeURIComponent(id)}/status`, { method: "PATCH", body: { status } }),
  integrations: () =>
    apiRequest<{
      events: Array<{ id: string; provider: string; eventType: string; externalId: string; status: string; attempts: number; createdAt: string }>;
      notifications: Array<{ id: string; channel: string; recipient: string; template: string; subject: string; status: string; createdAt: string }>;
    }>("/admin/integrations")
};

export const auditApi = {
  list: (query?: string) => apiRequest<Paginated<AuditEntry>>(`/audit-logs${query ? `?${query}` : ""}`)
};

export const dashboardApi = {
  me: () => apiRequest<DashboardSummary>("/dashboard/me/summary")
};
