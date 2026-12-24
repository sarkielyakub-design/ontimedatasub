const PRODUCTION_API_BASE = "https://ontimebackend-production-65be.up.railway.app/api/v1";

function normalizeApiBase(value: string | undefined): string {
  const raw = (value?.trim() || PRODUCTION_API_BASE).replace(/\/+$/, "");
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("NEXT_PUBLIC_API_BASE_URL must be an absolute URL."); }
  const path = url.pathname.replace(/\/+$/, "");
  if (/(?:\/api\/v1){2,}/i.test(path)) throw new Error("NEXT_PUBLIC_API_BASE_URL must contain /api/v1 only once.");
  if (path !== "" && path.toLowerCase() !== "/api/v1") throw new Error("NEXT_PUBLIC_API_BASE_URL may contain only the optional /api/v1 path.");
  if (url.username || url.password || url.search || url.hash) throw new Error("NEXT_PUBLIC_API_BASE_URL must not contain credentials, query parameters, or fragments.");
  const local = ["localhost", "127.0.0.1", "10.0.2.2"].includes(url.hostname);
  if (url.protocol !== "https:" && !local) throw new Error("Staging and production API URLs must use HTTPS.");
  if (!url.pathname || url.pathname === "/") url.pathname = "/api/v1";
  return url.toString().replace(/\/$/, "");
}

export const API_BASE = normalizeApiBase(process.env.NEXT_PUBLIC_API_BASE_URL);

export class ApiError extends Error {
  status: number;
  errorCode?: string;
  constructor(message: string, status = 0, errorCode?: string) { super(message); this.name = "ApiError"; this.status = status; this.errorCode = errorCode; }
}

export async function api<T = any>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try { response = await fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, { ...options, headers, cache: "no-store", credentials: "include" }); }
  catch { throw new ApiError("Cannot connect to the ONTIME API. Check the API URL and backend CORS configuration."); }
  let data: any = null;
  try { data = await response.clone().json(); } catch { /* Empty or non-JSON API response. */ }
  const authPath = /\/auth\/web\/login-pin\/login$/.test(path) || /\/(auth|admin)\/(web\/)?(login|register|refresh|logout|logout-all)$/.test(path);
  const errorCode = response.headers.get("X-Error-Code") || undefined;
  const detail = String(data?.detail || data?.message || "").toLowerCase();
  const transactionPinFailure = ["INVALID_TRANSACTION_PIN", "TRANSACTION_PIN_NOT_SET", "TRANSACTION_PIN_LOCKED"].includes(errorCode || "");
  const expired = response.status === 401 && !transactionPinFailure && errorCode !== "INVALID_ACCESS_TOKEN" && (errorCode === "ACCESS_TOKEN_EXPIRED" || errorCode === "SESSION_REVOKED" || ["invalid or expired access token", "invalid or expired admin access token", "session has expired", "session has been revoked", "could not validate credentials", "not authenticated"].some((message) => detail.includes(message)));
  const method = (options.method || "GET").toUpperCase();
  let replaySafe = method === "GET" || method === "HEAD";
  if (!replaySafe && options.body && headers.get("Content-Type")?.includes("application/json")) {
    try { replaySafe = Boolean(JSON.parse(String(options.body))?.idempotency_key); } catch { replaySafe = false; }
  }
  const purchaseRequest = /\/bigisub\/.*\/(purchase|buy)$/.test(path);
  if (purchaseRequest) replaySafe = false;
  if (expired && token && !authPath && typeof window !== "undefined") {
    const admin = path.startsWith("/admin/") || sessionStorage.getItem("ontime-admin-token") === token;
    try {
      const refreshPath = admin ? "/admin/web/refresh" : "/auth/web/refresh";
      const csrfName = admin ? "ontime-admin-csrf" : "ontime-customer-csrf";
      const csrf = sessionStorage.getItem(csrfName);
      if (csrf) {
        const refreshed = await fetch(`${API_BASE}${refreshPath}`, { method: "POST", credentials: "include", cache: "no-store", headers: { "X-CSRF-Token": decodeURIComponent(csrf) } });
        if (refreshed.ok) {
          const refreshData = await refreshed.json();
          if (refreshData?.csrf_token) sessionStorage.setItem(csrfName, String(refreshData.csrf_token));
          const nextToken = String(refreshData?.access_token || "");
          if (nextToken) {
            const storageKey = admin ? "ontime-admin-token" : "ontime-customer-token";
            sessionStorage.setItem(storageKey, nextToken);
            if (replaySafe) {
              const retryHeaders = new Headers(options.headers || {});
              if (options.body && !retryHeaders.has("Content-Type")) retryHeaders.set("Content-Type", "application/json");
              retryHeaders.set("Authorization", `Bearer ${nextToken}`);
              response = await fetch(`${API_BASE}${path.startsWith("/") ? path : `/${path}`}`, { ...options, headers: retryHeaders, cache: "no-store", credentials: "include" });
              data = null;
              try { data = await response.clone().json(); } catch { /* Empty or non-JSON API response. */ }
            }
          }
        } else if (refreshed.status === 401 || refreshed.status === 403) {
          sessionStorage.removeItem(admin ? "ontime-admin-token" : "ontime-customer-token");
          sessionStorage.removeItem(admin ? "ontime-admin-csrf" : "ontime-customer-csrf");
          window.location.assign(admin ? "/admin/login" : "/login");
        }
      }
    } catch {
      // Keep the current session during temporary connectivity failures.
    }
  }
  if (!response.ok) {
    const detail = data?.detail || data?.message || (typeof data === "string" ? data : `Request failed (${response.status})`);
    throw new ApiError(typeof detail === "string" ? detail : JSON.stringify(detail), response.status, errorCode);
  }
  return data as T;
}

export async function logoutWebSession(admin: boolean, accessToken: string | null) {
  const path = admin ? "/admin/web/logout" : "/auth/web/logout";
  const csrfName = admin ? "ontime-admin-csrf" : "ontime-customer-csrf";
  const csrf = typeof window === "undefined" ? "" : sessionStorage.getItem(csrfName) || "";
  try {
    await fetch(`${API_BASE}${path}`, { method: "POST", credentials: "include", cache: "no-store", headers: { "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": decodeURIComponent(csrf) } : {}), ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) } });
  } catch { /* Local logout must continue if the API is unreachable. */ }
  if (typeof window !== "undefined") sessionStorage.removeItem(admin ? "ontime-admin-csrf" : "ontime-customer-csrf");
}

export function money(value: unknown) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number.isFinite(amount) ? amount : 0);
}
export function dateText(value: unknown) {
  if (!value) return "—";
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}
export function shortId(value: unknown) { const text = String(value ?? ""); return text.length > 14 ? `${text.slice(0, 8)}…${text.slice(-4)}` : text || "—"; }
