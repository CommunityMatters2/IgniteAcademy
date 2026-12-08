import "server-only";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";

type DB = ReturnType<typeof drizzleNeon<typeof schema>>;

/** Errors from a pooled WebSocket that died while idle (the function was paused, Neon closed it, …). */
function isDroppedConnection(err: unknown) {
  // A dead WebSocket can reject with a bare ErrorEvent (no Error message at all).
  const e = err as { type?: unknown; constructor?: { name?: string } } | null;
  if (e && (e.constructor?.name === "ErrorEvent" || (e.type === "error" && !(err instanceof Error)))) return true;
  const msg = String((err as Error)?.message ?? err);
  return /Connection terminated|connection.*(closed|ended|reset)|ECONNRESET|socket hang up|Client has encountered a connection error/i.test(msg);
}

function queryText(arg: unknown) {
  return typeof arg === "string" ? arg : String((arg as { text?: string })?.text ?? "");
}

/**
 * The pool lives across requests on Fluid Compute, so an idle connection can be cut while
 * the instance is paused. Without care that surfaces as "Connection terminated unexpectedly"
 * (users bounced from login / clock-in) and an unhandled 'error' event that can crash the
 * instance. So: handle idle-client errors, drop idle clients quickly, and retry a read once
 * on a fresh connection. Writes are never retried, so nothing can be applied twice.
 */
function createPool(connectionString: string) {
  const pool = new Pool({ connectionString, max: 10, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 15_000 });
  pool.on("error", (err: unknown) => {
    // A broken idle client is removed from the pool automatically; just don't crash.
    console.warn("[db] idle connection error:", (err as Error)?.message ?? err);
  });
  const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
  pool.query = (async (...args: unknown[]) => {
    if (typeof args[args.length - 1] === "function") return query(...args); // callback style: pass through
    try {
      return await query(...args);
    } catch (err) {
      const isRead = /^\s*select\b/i.test(queryText(args[0]));
      if (!isRead || !isDroppedConnection(err)) throw err;
      console.warn("[db] retrying read after dropped connection");
      return query(...args);
    }
  }) as typeof pool.query;
  return pool;
}

/**
 * Production: Neon Postgres (DATABASE_URL is injected by the Vercel ↔ Neon integration).
 * Local dev without DATABASE_URL: an embedded Postgres (PGlite) stored in ./.pglite
 */
function createDb(): DB {
  const url = process.env.DATABASE_URL;
  if (url) {
    if (typeof WebSocket !== "undefined") neonConfig.webSocketConstructor = WebSocket;
    return drizzleNeon({ client: createPool(url), schema });
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. Connect Neon to this Vercel project.");
  }
  return drizzlePglite({ client: new PGlite("./.pglite"), schema }) as unknown as DB;
}

const globalForDb = globalThis as unknown as { __igniteDb?: DB };

function getDb() {
  if (!globalForDb.__igniteDb) globalForDb.__igniteDb = createDb();
  return globalForDb.__igniteDb;
}

/** Lazily connects on first query, so importing this module never opens a connection. */
export const db = new Proxy({} as DB, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

export { schema };
