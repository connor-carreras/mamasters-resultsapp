/**
 * DuckDB returns BigInts for INT64 columns, Date/Timestamp objects for dates, and
 * `{ width, scale, value }` structs for DECIMAL columns. JSON.stringify can't serialize
 * BigInts, and we want predictable scalar shapes on the frontend.
 */
export function jsonSafe(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "bigint") return Number(value);
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(jsonSafe);
  if (typeof value === "object") {
    // DuckDB DECIMAL: { width: number, scale: number, value: bigint | number }
    const obj = value as Record<string, unknown>;
    if (
      typeof obj.scale === "number" &&
      typeof obj.width === "number" &&
      (typeof obj.value === "bigint" || typeof obj.value === "number") &&
      Object.keys(obj).length === 3
    ) {
      const v = typeof obj.value === "bigint" ? Number(obj.value) : obj.value;
      return v / 10 ** obj.scale;
    }
    // DuckDB DATE: { days: number } — days since 1970-01-01
    if (typeof obj.days === "number" && Object.keys(obj).length === 1) {
      const ms = obj.days * 86_400_000;
      return new Date(ms).toISOString().slice(0, 10);
    }
    // DuckDB TIMESTAMP: { micros: bigint }
    if ((typeof obj.micros === "bigint" || typeof obj.micros === "number") && Object.keys(obj).length === 1) {
      const micros = typeof obj.micros === "bigint" ? Number(obj.micros) : obj.micros;
      return new Date(micros / 1000).toISOString();
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = jsonSafe(v);
    }
    return out;
  }
  return value;
}
