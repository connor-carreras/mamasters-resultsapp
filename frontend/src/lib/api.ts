import axios from "axios";

export const api = axios.create({
  baseURL: "/api",
  withCredentials: true,
});

// Forward the CSRF token on every state-changing request. The backend issues a
// random token on the first GET (mirrored to a non-HTTPOnly `csrf-token` cookie),
// and validates that the same value comes back in the X-CSRF-Token header on
// any unsafe-method request.
//
// If the cookie isn't present yet (e.g. user lands directly on /login and POSTs
// before AuthProvider's first GET has resolved), the interceptor fires a single
// /api/health GET to seed it.
let bootstrap: Promise<void> | null = null;
function ensureCsrfCookie(): Promise<void> {
  if (readCookie("csrf-token")) return Promise.resolve();
  if (!bootstrap) {
    bootstrap = fetch("/api/health", { credentials: "include" }).then(
      () => undefined,
      () => undefined,
    );
  }
  return bootstrap;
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

function readCookie(name: string): string | null {
  const m = document.cookie.match(
    new RegExp("(?:^|; )" + name.replace(/[.$?*|{}()[\]\\/+^]/g, "\\$&") + "=([^;]*)"),
  );
  return m ? decodeURIComponent(m[1]) : null;
}
