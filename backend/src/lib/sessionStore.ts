import type { Store } from "express-session";
import { RedisStore } from "connect-redis";
import { createClient } from "redis";

/** A readable one-liner for a Redis connection error. ECONNREFUSED on a host
 *  with IPv4+IPv6 arrives as an AggregateError with an empty message. Never
 *  includes the URL — on Render it carries the Redis password. */
function describe(err: unknown): string {
  const e = err as { message?: string; code?: string; errors?: Array<{ code?: string; message?: string }>; cause?: unknown };
  if (e?.errors?.length) return [...new Set(e.errors.map((x) => x.code ?? x.message))].join(", ");
  if (e?.message) return e.message;
  if (e?.code) return e.code;
  if (e?.cause) return describe(e.cause);
  return String(err);
}

/**
 * Session store. With `REDIS_URL` set (Render Key Value's internal URL), sessions
 * live in Redis: they survive deploys/restarts, and Redis expires each one from
 * its cookie's maxAge, so nothing accumulates.
 *
 * Without `REDIS_URL` this returns `undefined`, which makes express-session fall
 * back to its in-memory store — fine for local dev; in production it logs a
 * warning so deploying before Redis exists doesn't take the site down.
 *
 * Fail-fast: if REDIS_URL is set but Redis can't be reached at boot, this throws
 * and the process exits, so Render keeps the previous deploy live instead of
 * promoting a half-working one. After a successful connect, the client keeps
 * reconnecting indefinitely through transient drops.
 */
export async function createSessionStore(): Promise<Store | undefined> {
  const url = process.env.REDIS_URL;
  if (!url) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[session] REDIS_URL not set — sessions will not survive restarts");
    }
    return undefined;
  }

  let ready = false;
  const client = createClient({
    url,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) =>
        !ready && retries >= 3
          ? new Error("Redis unreachable at startup")
          : Math.min(retries * 200, 5000),
    },
  });
  // node-redis emits 'error' on every failed (re)connect; an unhandled 'error'
  // event would crash the process, so log it instead.
  client.on("error", (err: unknown) => console.error(`[redis] ${describe(err)}`));

  try {
    await client.connect();
  } catch (err) {
    throw new Error(`[session] Could not connect to Redis at startup (${describe(err)}). Refusing to start.`);
  }
  ready = true;
  console.log("[session] using Redis session store");
  return new RedisStore({ client, prefix: "mam:sess:" });
}
