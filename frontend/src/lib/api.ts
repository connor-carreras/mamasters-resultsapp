import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

// Forward the CSRF token on every state-changing request. The backend validates
// that the X-CSRF-Token header matches the token in the session, which it mirrors
// to a non-HTTPOnly `csrf-token` cookie.
//
// The backend mints tokens ONLY at GET /api/auth/csrf (and on login) — plain GETs
// never create one, so anonymous visitors don't get server-side sessions. Before
// any POST without a cookie, the interceptor fetches /api/auth/csrf first.
let bootstrap: Promise<void> | null = null;
function fetchCsrfToken(): Promise<void> {
  if (!bootstrap) {
    bootstrap = fetch("/api/auth/csrf", { credentials: "include" })
      .then(
        () => undefined,
        () => undefined,
      )
      // Reset once settled: a later bootstrap (cookie cleared after logout or
      // session expiry) must actually refetch, not reuse this resolved promise.
      .finally(() => {
        bootstrap = null;
      });
  }
  return bootstrap;
}
function ensureCsrfCookie(): Promise<void> {
  return readCookie("csrf-token") ? Promise.resolve() : fetchCsrfToken();
}

api.interceptors.request.use(async (config) => {
  const method = (config.method ?? "get").toLowerCase();
  if (method === "get" || method === "head" || method === "options") return config;
  await ensureCsrfCookie();
  const token = readCookie("csrf-token");
  if (token) {
    if (typeof config.headers?.set === "function") {
      config.headers.set("X-CSRF-Token", token);
    } else {
      (config.headers as Record<string, string>)["X-CSRF-Token"] = token;
    }
  }
  return config;
});

// Self-heal a stale token: if the session behind our cookie expired between page
// load and submit, the backend answers 403 "Invalid CSRF token". Drop the dead
// cookie, fetch a fresh token, and retry the request once. Matched on the body,
// not the status alone — role denials are also 403 ("Forbidden").
api.interceptors.response.use(undefined, async (error) => {
  const config = error?.config as (typeof error.config & { _csrfRetried?: boolean }) | undefined;
  if (
    config &&
    !config._csrfRetried &&
    error.response?.status === 403 &&
    error.response?.data?.error === "Invalid CSRF token"
  ) {
    config._csrfRetried = true;
    document.cookie = "csrf-token=; Max-Age=0; path=/";
    await fetchCsrfToken();
    return api.request(config);
  }
  return Promise.reject(error);
});

function readCookie(name: string): string | null {
  const m = document.cookie.match(
    new RegExp("(?:^|; )" + name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&") + "=([^;]*)"),
  );
  return m ? decodeURIComponent(m[1]) : null;
}
