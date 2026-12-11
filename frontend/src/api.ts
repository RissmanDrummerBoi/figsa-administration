import type {
  Admin,
  AuditEntry,
  CardResponse,
  CodeRegistration,
  DashboardSummary,
  District,
  EventOverview,
  GameEvent,
  LiveScores,
  Match,
  Member,
  MembershipReport,
  Municipality,
  OutstandingReport,
  Paginated,
  Payment,
  Player,
  Province,
  PublicReferenceData,
  PublicRegistrationProfile,
  ReceiptResponse,
  Registration,
  RevenueReport,
  SessionResponse,
  Settings,
  SportingCode,
  Team,
} from "./types";

const BASE = "/api";

export class ApiError extends Error {
  status: number;
  fields: Record<string, string | string[]>;

  constructor(status: number, message: string, fields: Record<string, string | string[]> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }

  fieldError(name: string): string | undefined {
    const value = this.fields[name] ?? this.fields[camel(name)];
    if (!value) return undefined;
    return Array.isArray(value) ? value[0] : value;
  }
}

function camel(value: string) {
  return value.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

let csrfToken = readCookie("csrftoken") ?? "";

export function setCsrfToken(token: string) {
  csrfToken = token;
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function normalizePath(path: string) {
  if (path.startsWith("/api/")) path = path.slice(4);
  const [base, ...queryParts] = path.split("?");
  const isFile = /\.[a-z0-9]+$/i.test(base.split("/").pop() ?? "");
  const normalized = base.endsWith("/") || isFile ? base : `${base}/`;
  const query = queryParts.join("?");
  return BASE + normalized + (query ? `?${query}` : "");
}

type Query = Record<string, string | number | boolean | null | undefined>;

export function toQuery(params?: Query): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    csrfToken = readCookie("csrftoken") ?? csrfToken;
    headers["X-CSRFToken"] = csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(normalizePath(path), {
      method,
      headers,
      credentials: "same-origin",
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }

  csrfToken = readCookie("csrftoken") ?? csrfToken;

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text.slice(0, 300) };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && !path.includes("/auth/")) {
      window.dispatchEvent(new Event("figsa:unauthorized"));
    }
    const payload = (data ?? {}) as { detail?: string; fields?: Record<string, string | string[]> };
    throw new ApiError(
      response.status,
      payload.detail || "Something went wrong. Please try again.",
      payload.fields || {},
    );
  }

  return data as T;
}

export const api = {
  get: <T>(path: string, params?: Query) => request<T>("GET", path + toQuery(params)),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  delete: (path: string) => request<void>("DELETE", path),
};

export async function download(path: string, fallbackName: string) {
  const response = await fetch(normalizePath(path), { credentials: "same-origin" });
  if (!response.ok) throw new ApiError(response.status, "Could not download the file.");
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = /filename="?([^";]+)"?/.exec(disposition);
  const name = match ? match[1] : fallbackName;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export const auth = {
  session: () => api.get<SessionResponse>("/auth/session"),
  setup: (body: { name: string; email: string; password: string }) =>
    api.post<{ admin: Admin }>("/auth/setup", body),
  login: (body: { email: string; password: string }) => api.post<{ admin: Admin }>("/auth/login", body),
  logout: () => api.post<{ detail: string }>("/auth/logout"),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    api.post<{ detail: string }>("/auth/password", body),
};

export const members = {
  list: (params?: Query) => api.get<Paginated<Member>>("/members", params),
  get: (id: number) => api.get<Member>(`/members/${id}`),
  create: (body: unknown) => api.post<Member>("/members", body),
  update: (id: number, body: unknown) => api.patch<Member>(`/members/${id}`, body),
  remove: (id: number) => api.delete(`/members/${id}`),
  setStatus: (id: number, deactivated: boolean, reason = "") =>
    api.post<Member>(`/members/${id}/status`, { deactivated, reason }),
  renew: (id: number) => api.post<Member>(`/members/${id}/renew`),
  card: (id: number) => api.get<CardResponse>(`/members/${id}/card`),
};

export const geography = {
  provinces: () => api.get<Province[]>("/provinces"),
  province: (id: number) => api.get<Province>(`/provinces/${id}`),
  districts: (params?: Query) => api.get<District[]>("/districts", params),
  createDistrict: (body: { name: string; province?: number }) => api.post<District>("/districts", body),
  updateDistrict: (id: number, body: { name: string }) => api.patch<District>(`/districts/${id}`, body),
  removeDistrict: (id: number) => api.delete(`/districts/${id}`),
  municipalities: (params?: Query) => api.get<Municipality[]>("/municipalities", params),
  createMunicipality: (body: { name: string; district: number }) =>
    api.post<Municipality>("/municipalities", body),
  updateMunicipality: (id: number, body: { name: string }) =>
    api.patch<Municipality>(`/municipalities/${id}`, body),
  removeMunicipality: (id: number) => api.delete(`/municipalities/${id}`),
};

export const codes = {
  list: () => api.get<SportingCode[]>("/codes"),
  get: (id: number) => api.get<SportingCode>(`/codes/${id}`),
  create: (body: unknown) => api.post<SportingCode>("/codes", body),
  update: (id: number, body: unknown) => api.patch<SportingCode>(`/codes/${id}`, body),
  remove: (id: number) => api.delete(`/codes/${id}`),
  registrations: (params?: Query) => api.get<CodeRegistration[]>("/code-registrations", params),
  register: (body: unknown) => api.post<CodeRegistration>("/code-registrations", body),
  updateRegistration: (id: number, body: unknown) =>
    api.patch<CodeRegistration>(`/code-registrations/${id}`, body),
  removeRegistration: (id: number) => api.delete(`/code-registrations/${id}`),
};

export const teams = {
  list: (params?: Query) => api.get<Paginated<Team>>("/teams", params),
  get: (id: number) => api.get<Team>(`/teams/${id}`),
  create: (body: unknown) => api.post<Team>("/teams", body),
  update: (id: number, body: unknown) => api.patch<Team>(`/teams/${id}`, body),
  remove: (id: number) => api.delete(`/teams/${id}`),
  players: (id: number) => api.get<Player[]>(`/teams/${id}/players`),
};

export const players = {
  list: (params?: Query) => api.get<Paginated<Player>>("/players", params),
  get: (id: number) => api.get<Player>(`/players/${id}`),
  create: (body: unknown) => api.post<Player>("/players", body),
  update: (id: number, body: unknown) => api.patch<Player>(`/players/${id}`, body),
  remove: (id: number) => api.delete(`/players/${id}`),
};

export const publicScores = {
  live: (eventId?: number) =>
    api.get<LiveScores>("/public/live-scores", eventId ? { eventId } : undefined),
};

export const registrations = {
  reference: () => api.get<PublicReferenceData>("/public/reference"),
  create: (body: unknown) => api.post<PublicRegistrationProfile>("/public/registrations", body),
  lookup: (reference: string, contact: string) =>
    api.post<PublicRegistrationProfile>("/public/registrations/lookup", { reference, contact }),
  list: (params?: Query) => api.get<Paginated<Registration>>("/registrations", params),
  update: (id: number, body: unknown) => api.patch<Registration>(`/registrations/${id}`, body),
  remove: (id: number) => api.delete(`/registrations/${id}`),
};

export const events = {
  list: (params?: Query) => api.get<Paginated<GameEvent>>("/events", params),
  get: (id: number) => api.get<GameEvent>(`/events/${id}`),
  overview: (id: number) => api.get<EventOverview>(`/events/${id}/overview`),
  liveScores: (eventId?: number) =>
    api.get<LiveScores>("/live-scores", eventId ? { eventId } : undefined),
  create: (body: unknown) => api.post<GameEvent>("/events", body),
  update: (id: number, body: unknown) => api.patch<GameEvent>(`/events/${id}`, body),
  remove: (id: number) => api.delete(`/events/${id}`),
  matches: (params?: Query) => api.get<Paginated<Match>>("/matches", params),
  createMatch: (body: unknown) => api.post<Match>("/matches", body),
  updateMatch: (id: number, body: unknown) => api.patch<Match>(`/matches/${id}`, body),
  removeMatch: (id: number) => api.delete(`/matches/${id}`),
};

export const payments = {
  list: (params?: Query) => api.get<Paginated<Payment>>("/payments", params),
  get: (id: number) => api.get<Payment>(`/payments/${id}`),
  create: (body: unknown) => api.post<Payment>("/payments", body),
  void: (id: number) => api.post<Payment>(`/payments/${id}/void`),
  receipt: (id: number) => api.get<ReceiptResponse>(`/payments/${id}/receipt`),
};

export const reports = {
  summary: () => api.get<DashboardSummary>("/reports/summary"),
  membership: () => api.get<MembershipReport>("/reports/membership"),
  revenue: (params?: Query) => api.get<RevenueReport>("/reports/revenue", params),
  outstanding: () => api.get<OutstandingReport>("/reports/outstanding"),
};

export const administration = {
  admins: () => api.get<Admin[]>("/admins"),
  createAdmin: (body: unknown) => api.post<Admin>("/admins", body),
  updateAdmin: (id: number, body: unknown) => api.patch<Admin>(`/admins/${id}`, body),
  removeAdmin: (id: number) => api.delete(`/admins/${id}`),
  resetPassword: (id: number, password: string) =>
    api.post<{ detail: string }>(`/admins/${id}/reset_password`, { password }),
  audit: (params?: Query) => api.get<Paginated<AuditEntry>>("/audit", params),
};

export const settingsApi = {
  get: () => api.get<Settings>("/settings"),
  update: (body: unknown) => api.put<Settings>("/settings", body),
};

export function money(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "—";
  return `R${(cents / 100).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function centsFromRands(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value.replace(/[Rr\s,]/g, ""));
  if (!Number.isFinite(parsed)) return null;
  return Math.round(parsed * 100);
}

export function randsFromCents(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return (cents / 100).toFixed(2);
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-ZA", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-ZA", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function titleCase(value: string | null | undefined): string {
  if (!value) return "—";
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}
