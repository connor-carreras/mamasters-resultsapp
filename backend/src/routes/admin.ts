import { Router } from "express";
import multer from "multer";
import { XMLParser } from "fast-xml-parser";
import { runQuery, runStatement, sql, sqlIdent, type Query } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import { uploadToS3, s3Configured } from "../lib/s3.js";
import { requireAdmin } from "../middleware/auth.js";
import * as ingest from "../queries/ingestion.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const SCHEDULE_TABLE = "schedule";
const SCHEDULE_TABLE_IDENT = sqlIdent(SCHEDULE_TABLE);

const router = Router();

router.use(requireAdmin);

router.post("/upload-results", upload.single("file"), async (req, res, next) => {
  try {
    const season = String(req.body.season ?? "");
    const race = String(req.body.race ?? "");
    const software = String(req.body.software ?? ""); // "Split Second" | "Vola"
    if (!season || !race || !software) {
      return res.status(400).json({ error: "season, race, and software required" });
    }
    if (!req.file) return res.status(400).json({ error: "XML file required" });

    if (!s3Configured()) {
      return res.status(500).json({
        error:
          "AWS credentials not configured — race ingestion uses S3-staged JSON. Set AWS_KEY/AWS_SECRET in .env.",
      });
    }

    // Keep tag/attribute values as strings — fast-xml-parser's default
    // `parseTagValue: true` will turn things like "X4612925" (alphanumeric ID) into
    // numbers or null in some edge cases. We need raw strings so the SQL ingestion
    // path can extract them with json_extract_string consistently.
    const parser = new XMLParser({
      ignoreAttributes: false,
      attributeNamePrefix: "",
      parseTagValue: false,
      parseAttributeValue: false,
      trimValues: true,
    });
    const xmlText = req.file.buffer.toString("utf8");
    const parsed = parser.parse(xmlText);

    const ts = Math.floor(Date.now() / 1000);
    const prefix = software === "Vola" ? "vola_" : "results_";
    const objectKey = `race-results/${prefix}${ts}.json`;
    await uploadToS3(objectKey, JSON.stringify(parsed));
    // Stash the raw XML alongside the JSON so we can audit the conversion if needed.
    await uploadToS3(`race-results/${prefix}${ts}.xml`, xmlText);

    if (software === "Split Second") {
      await runStatement(ingest.q_insert_results(season, race, objectKey));
    } else if (software === "Vola") {
      await runStatement(ingest.q_insert_vola_temp(season, race, objectKey));
      await runStatement(ingest.q_insert_vola_to_results(season));
      await runStatement("truncate table vola_results_temp");
    } else {
      return res.status(400).json({ error: "Unsupported timing software" });
    }

    const rows = await runQuery(ingest.q_show_results);
    res.json({ ok: true, objectKey, preview: jsonSafe(rows) });
  } catch (err) {
    next(err);
  }
});

router.post("/upload-members", upload.single("file"), async (req, res, next) => {
  try {
    const season = String(req.body.season ?? "");
    if (!season) return res.status(400).json({ error: "season required" });
    if (!req.file) return res.status(400).json({ error: "CSV file required" });
    if (!s3Configured()) {
      return res.status(500).json({
        error: "AWS credentials not configured — members ingestion uses S3-staged CSV.",
      });
    }

    await uploadToS3("mam_members.csv", req.file.buffer);
    await runStatement(ingest.q_copy_members(season));

    const rows = await runQuery(ingest.q_show_members);
    res.json({ ok: true, preview: jsonSafe(rows) });
  } catch (err) {
    next(err);
  }
});

router.get("/schedule", async (req, res, next) => {
  try {
    const season = String(req.query.season ?? "");
    // Always return the schedule's column list so the editor can show the right
    // headers even for seasons that have no rows yet.
    const { names, types } = await getTableColumns(SCHEDULE_TABLE);
    const columns = [...names];

    if (!season) return res.json({ columns, columnTypes: types, rows: [] });
    const rows = await runQuery(sql`select * from ${SCHEDULE_TABLE_IDENT} where season = ${season}`);
    res.json({ columns, columnTypes: types, rows: jsonSafe(rows) });
  } catch (err) {
    next(err);
  }
});

interface ScheduleChange {
  type: "insert" | "update" | "delete";
  // For update/delete: row index → original row from the GET response (used to build WHERE clause)
  original?: Record<string, unknown>;
  // For insert/update: new column values
  values?: Record<string, unknown>;
}

router.post("/schedule", async (req, res, next) => {
  try {
    const changes: ScheduleChange[] = req.body?.changes ?? [];
    if (!Array.isArray(changes)) return res.status(400).json({ error: "changes[] required" });

    // Column names arrive in the request body, so they can't be trusted as SQL
    // identifiers. Whitelist them against the live table before building anything.
    const { names: allowed } = await getTableColumns(SCHEDULE_TABLE);

    const stmts: Query[] = [];
    for (const c of changes) {
      if (c.type === "delete" && c.original) {
        stmts.push(buildDelete(SCHEDULE_TABLE, c.original, allowed));
      } else if (c.type === "update" && c.original && c.values) {
        stmts.push(buildUpdate(SCHEDULE_TABLE, c.values, c.original, allowed));
      } else if (c.type === "insert" && c.values) {
        stmts.push(buildInsert(SCHEDULE_TABLE, c.values, allowed));
      }
    }

    for (const stmt of stmts) await runStatement(stmt);
    res.json({ ok: true, statements: stmts.map((q) => q.sql) });
  } catch (err) {
    next(err);
  }
});

async function getTableColumns(table: string) {
  const colInfo = await runQuery<{ column_name: string; column_type: string }>(
    // Table names here are hard-coded constants; describe takes an identifier directly.
    `describe ${table}`
  );
  const names = new Set(colInfo.map((c) => c.column_name));
  const types = Object.fromEntries(colInfo.map((c) => [c.column_name, c.column_type]));
  return { names, types };
}

/** Drop any key that isn't a real column on the table. Throws if nothing is left. */
function pickAllowed(obj: Record<string, unknown>, allowed: Set<string>): [string, unknown][] {
  const entries = Object.entries(obj).filter(([k]) => allowed.has(k));
  if (entries.length === 0) {
    throw new Error("no valid columns in request body");
  }
  return entries;
}

// Empty strings come from blank cells in the editor — treat them as NULL so DuckDB
// doesn't try to coerce '' to a non-string type (e.g. BOOL, INT) and throw.
function normalizeVal(v: unknown): null | boolean | string | number {
  if (v === null || v === undefined || v === "None" || v === "") return null;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v;
  // Recognize boolean-ish strings from the editor's text inputs
  const s = String(v).trim();
  if (s.toLowerCase() === "true") return true;
  if (s.toLowerCase() === "false") return false;
  return s;
}

// NULL / TRUE / FALSE have no bindable representation, so they're inlined as
// keywords; every other value becomes a `?` placeholder with a bound param.
function buildAssignment(k: string, raw: unknown): { fragment: string; params: unknown[] } {
  const v = normalizeVal(raw);
  if (v === null) return { fragment: `${k} = NULL`, params: [] };
  if (v === true) return { fragment: `${k} = TRUE`, params: [] };
  if (v === false) return { fragment: `${k} = FALSE`, params: [] };
  return { fragment: `${k} = ?`, params: [v] };
}

function buildPredicate(k: string, raw: unknown): { fragment: string; params: unknown[] } {
  const v = normalizeVal(raw);
  if (v === null) return { fragment: `${k} IS NULL`, params: [] };
  if (v === true) return { fragment: `${k} = TRUE`, params: [] };
  if (v === false) return { fragment: `${k} = FALSE`, params: [] };
  return { fragment: `${k} = ?`, params: [v] };
}

function buildUpdate(
  table: string,
  values: Record<string, unknown>,
  where: Record<string, unknown>,
  allowed: Set<string>
): Query {
  const setFrags: string[] = [];
  const whereFrags: string[] = [];
  const params: unknown[] = [];

  for (const [k, v] of pickAllowed(values, allowed)) {
    const a = buildAssignment(k, v);
    setFrags.push(a.fragment);
    params.push(...a.params);
  }
  for (const [k, v] of pickAllowed(where, allowed)) {
    const p = buildPredicate(k, v);
    whereFrags.push(p.fragment);
    params.push(...p.params);
  }

  return {
    sql: `UPDATE ${table} SET ${setFrags.join(", ")} WHERE ${whereFrags.join(" AND ")}`,
    params: params as Query["params"],
  };
}

function buildInsert(table: string, values: Record<string, unknown>, allowed: Set<string>): Query {
  const cols: string[] = [];
  const valueFrags: string[] = [];
  const params: unknown[] = [];
  for (const [k, raw] of pickAllowed(values, allowed)) {
    const v = normalizeVal(raw);
    cols.push(k);
    if (v === null) valueFrags.push("NULL");
    else if (v === true) valueFrags.push("TRUE");
    else if (v === false) valueFrags.push("FALSE");
    else {
      valueFrags.push("?");
      params.push(v);
    }
  }
  return {
    sql: `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${valueFrags.join(", ")})`,
    params: params as Query["params"],
  };
}

function buildDelete(table: string, where: Record<string, unknown>, allowed: Set<string>): Query {
  const whereFrags: string[] = [];
  const params: unknown[] = [];
  for (const [k, v] of pickAllowed(where, allowed)) {
    const p = buildPredicate(k, v);
    whereFrags.push(p.fragment);
    params.push(...p.params);
  }
  return {
    sql: `DELETE FROM ${table} WHERE ${whereFrags.join(" AND ")}`,
    params: params as Query["params"],
  };
}

export default router;
