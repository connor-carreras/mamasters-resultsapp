import { DuckDBInstance, DuckDBConnection, DuckDBValue } from "@duckdb/node-api";

let instancePromise: Promise<DuckDBInstance> | null = null;

function getInstance(): Promise<DuckDBInstance> {
  if (!instancePromise) {
    const token = process.env.RACING_MD_TOKEN;
    if (!token) throw new Error("RACING_MD_TOKEN is not set");
    instancePromise = DuckDBInstance.create(`md:mamasters?motherduck_token=${token}`);
  }
  return instancePromise;
}

export async function getConnection(): Promise<DuckDBConnection> {
  const instance = await getInstance();
  return instance.connect();
}

/**
 * A parameterized SQL query: a SQL string with `?` placeholders and the values
 * that will be bound to them. Build one with the `sql` tagged template.
 */
export interface Query {
  readonly sql: string;
  readonly params: DuckDBValue[];
}

const QUERY_BRAND = Symbol("Query");
function isQuery(v: unknown): v is Query {
  return typeof v === "object" && v !== null && (v as { [QUERY_BRAND]?: true })[QUERY_BRAND] === true;
}

/** Wrapper for SQL identifiers (table/column names) that must be inlined literally. */
class SqlIdent {
  constructor(public readonly name: string) {}
}

/**
 * Whitelist a SQL identifier (table or column name). Throws if the string isn't
 * a valid identifier — letters, digits, underscores, and at most one dot for
 * `schema.table` references. Use this for any name that came from a request body.
 */
export function sqlIdent(name: string): SqlIdent {
  if (!/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/.test(name)) {
    throw new Error(`invalid SQL identifier: ${name}`);
  }
  return new SqlIdent(name);
}

/** Marker for a fragment of SQL that must be inlined literally — use sparingly. */
class SqlRaw {
  constructor(public readonly sql: string) {}
}

/** Inline a literal SQL fragment into a `sql` template. The caller is responsible
 *  for proving the fragment is safe (e.g. it's a hard-coded string). */
export function sqlRaw(fragment: string): SqlRaw {
  return new SqlRaw(fragment);
}

/**
 * Inline a value as a SQL literal (single-quote-escaped string, or a numeric /
 * boolean / NULL literal). Use this only when parameter binding is unavailable
 * — most notably inside DuckDB `PIVOT` statements, whose query rewriter runs
 * before the parameter binder and therefore can't resolve `?` placeholders.
 *
 * Accepts only string / number / boolean / null. Non-finite numbers throw.
 */
export function lit(value: string | number | boolean | null | undefined): SqlRaw {
  if (value === null || value === undefined) return new SqlRaw("NULL");
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`unsafe numeric literal: ${value}`);
    return new SqlRaw(String(value));
  }
  if (typeof value === "boolean") return new SqlRaw(value ? "TRUE" : "FALSE");
  // String — single-quote-escape for DuckDB
  return new SqlRaw("'" + String(value).replace(/'/g, "''") + "'");
}

/**
 * Tagged template that builds a parameterized SQL `Query`. Every interpolated
 * value becomes a `?` placeholder bound to that value at runtime.
 *
 *   const q = sql`select * from t where season = ${season}`;
 *
 * Special interpolation values:
 *   - `sqlIdent("col")`     — inlined literally as an identifier
 *   - `sqlRaw("X OR Y")`    — inlined literally as raw SQL (caller-trusted)
 *   - an array              — expanded to `?, ?, ?` and the items appended to params
 *   - another `sql` Query   — composed in place, with its params concatenated
 */
export function sql(strings: TemplateStringsArray, ...values: unknown[]): Query {
  let out = strings[0];
  const params: DuckDBValue[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v instanceof SqlIdent) {
      out += v.name;
    } else if (v instanceof SqlRaw) {
      out += v.sql;
    } else if (isQuery(v)) {
      out += v.sql;
      params.push(...v.params);
    } else if (Array.isArray(v)) {
      if (v.length === 0) {
        // empty list — emit something that's still valid inside `IN (...)` etc.
        out += "NULL";
      } else {
        out += v.map(() => "?").join(", ");
        params.push(...(v as DuckDBValue[]));
      }
    } else {
      out += "?";
      params.push(v as DuckDBValue);
    }
    out += strings[i + 1];
  }
  return Object.assign({ sql: out, params }, { [QUERY_BRAND]: true as const });
}

function asPair(q: Query | string): { sql: string; params: DuckDBValue[] } {
  return typeof q === "string" ? { sql: q, params: [] } : { sql: q.sql, params: q.params };
}

export async function runQuery<T = Record<string, unknown>>(
  query: Query | string
): Promise<T[]> {
  const { sql, params } = asPair(query);
  const conn = await getConnection();
  try {
    const reader = await conn.runAndReadAll(sql, params);
    return reader.getRowObjects() as T[];
  } finally {
    conn.disconnectSync();
  }
}

export async function runStatement(query: Query | string): Promise<void> {
  const { sql, params } = asPair(query);
  const conn = await getConnection();
  try {
    await conn.run(sql, params);
  } finally {
    conn.disconnectSync();
  }
}
