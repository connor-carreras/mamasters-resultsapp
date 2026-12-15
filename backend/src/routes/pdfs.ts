import { Router, Response } from "express";
import PDFDocument from "pdfkit";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { runQuery, runStatement, sql, type Query } from "../lib/db.js";
import { jsonSafe } from "../lib/format.js";
import { requireAdmin } from "../middleware/auth.js";
import * as gender from "../queries/gender.js";
import * as classQ from "../queries/class.js";
import * as overall from "../queries/overall.js";
import * as team from "../queries/team.js";

const router = Router();
router.use(requireAdmin);

// Bundled Inter cuts — used for titles and any non-data text. Data cells stay
// in Courier so the times line up. Two TTFs because PDFKit needs a real bold
// cut to render bold text (the variable font doesn't expose its wght axis).
const ASSETS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../assets/fonts"
);
const INTER_PATH = path.join(ASSETS_DIR, "Inter.ttf");
const INTER_BOLD_PATH = path.join(ASSETS_DIR, "Inter-Bold.ttf");

type Align = "left" | "right" | "center";

interface Column {
  header: string;
  align?: Align; // default left for strings, right for numerics
  /**
   * When true, the column may shrink and its cells wrap onto extra lines
   * (e.g. Name). Columns without it always get their full content width and
   * never wrap, so times and points stay on one line.
   */
  wrap?: boolean;
}

interface Section {
  title: string;
  /** When true, render only the title — used for headings like the medals banner. */
  titleOnly?: boolean;
  columns: Column[];
  rows: string[][];
}

/**
 * Format a raw DuckDB cell value for display in the PDF.
 * - Normalizes BigInts/Numbers/DECIMAL via jsonSafe
 * - Trims trailing zeros on decimal numbers ("587.670000000" → "587.67")
 */
function fmt(v: unknown): string {
  const safe = jsonSafe(v);
  if (safe === null || safe === undefined) return "";
  if (typeof safe === "number") return String(parseFloat(safe.toFixed(6)));
  if (typeof safe === "string" && /^-?\d+\.\d+$/.test(safe)) {
    return String(parseFloat(safe));
  }
  return String(safe);
}

// === Layout constants =======================================================
const PAGE_MARGIN = 40;
const TITLE_SIZE = 18; // bold report-type line
const RACE_TITLE_SIZE = 14; // race name line — slightly smaller than the report type
const SECTION_TITLE_SIZE = 12;
const HEADER_TEXT_SIZE = 9;
const CELL_TEXT_SIZE = 9;
const ROW_HEIGHT = 16;
const HEADER_HEIGHT = 18;
const CELL_PAD_X = 6;
const CELL_PAD_Y = 4;
const FIXED_COL_SLACK = 6; // extra breathing room for non-wrapping columns (times, points)
const MIN_WRAP_COL_W = 90; // narrowest a wrapping column (Name) starts at
const SECTION_GAP = 22; // vertical gap between consecutive sections
const RULE_COLOR = "#cbd5e1"; // slate-300 — table borders / dividers
const ZEBRA_COLOR = "#f1f5f9"; // slate-100 — alternating row background
const HEADER_BG = "#0f172a"; // slate-900 — header row background
const HEADER_FG = "#ffffff";

function streamPdf(
  res: Response,
  filename: string,
  raceTitle: string,
  reportTitle: string,
  sections: Section[]
) {
  // bufferPages defers page emission until end(), letting us stamp a per-page
  // header (the page-N-of-M counter) once total page count is known.
  const doc = new PDFDocument({ size: "LETTER", margin: PAGE_MARGIN, bufferPages: true });
  doc.registerFont("Inter", INTER_PATH);
  doc.registerFont("Inter-Bold", INTER_BOLD_PATH);

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  doc.pipe(res);

  const contentWidth = doc.page.width - 2 * PAGE_MARGIN;

  // Page title — two lines:
  //   1. Race name in Inter Regular
  //   2. Report type (e.g. "Results by Gender") in Inter Bold for emphasis.
  // Pass x/y/options explicitly so PDFKit doesn't inherit alignment or width
  // from any prior text() call.
  doc
    .font("Inter")
    .fontSize(RACE_TITLE_SIZE)
    .fillColor("#0f172a")
    .text(raceTitle, PAGE_MARGIN, doc.y, { align: "left", width: contentWidth });
  doc
    .font("Inter-Bold")
    .fontSize(TITLE_SIZE)
    .fillColor("#0f172a")
    .text(reportTitle, PAGE_MARGIN, doc.y, { align: "left", width: contentWidth });
  doc.moveDown(1);

  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];

    // Section title — explicit x, width, alignment so it doesn't inherit
    // right-aligned + narrow-width state left over from the last cell of the
    // previous table.
    doc
      .font("Inter")
      .fontSize(SECTION_TITLE_SIZE)
      .fillColor("#0f172a")
      .text(s.title, PAGE_MARGIN, doc.y, { align: "left", width: contentWidth });
    doc.moveDown(0.5);

    // Title-only sections (e.g. the medals banner) skip the table render entirely.
    if (!s.titleOnly && s.columns.length > 0 && s.rows.length > 0) {
      renderTable(doc, s);
    }

    // Generous spacing between sections.
    if (i < sections.length - 1) doc.y += SECTION_GAP;
  }

  // Stamp "N / total" in the top-right of every page now that page count is
  // known. switchToPage moves the cursor to the page margin, but we draw with
  // absolute x/y so that doesn't affect us.
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    doc
      .font("Inter")
      .fontSize(9)
      .fillColor("#64748b") // slate-500 — quiet, not the eye-catching part
      .text(`${i + 1} / ${range.count}`, 0, PAGE_MARGIN / 2, {
        align: "right",
        width: doc.page.width - PAGE_MARGIN,
        lineBreak: false,
      });
  }

  doc.end();
}

function renderTable(doc: PDFKit.PDFDocument, s: Section) {
  const pageW = doc.page.width - 2 * PAGE_MARGIN;

  // Natural width of each column = widest cell content. Headers are measured
  // in the Inter cut they're drawn in; body cells in Courier. Default-align
  // numeric columns to the right, everything else to the left.
  const columns = s.columns.map((col, i) => {
    doc.font("Inter").fontSize(HEADER_TEXT_SIZE);
    const headerW = doc.widthOfString(col.header);
    doc.font("Courier").fontSize(CELL_TEXT_SIZE);
    const maxBody = s.rows.reduce(
      (m, r) => Math.max(m, doc.widthOfString(String(r[i] ?? ""))),
      0
    );
    const align: Align =
      col.align ?? (s.rows.every((r) => isNumericish(r[i])) ? "right" : "left");
    const natural = Math.max(headerW, maxBody) + 2 * CELL_PAD_X;
    const twoLine = col.wrap ? twoLineWidth(doc, s.rows.map((r) => String(r[i] ?? "")), natural) : natural;
    return { ...col, align, natural, twoLine, width: col.wrap ? Math.min(natural, MIN_WRAP_COL_W) : natural };
  });

  // Hand out the page width in priority order. Fixed columns (times, points)
  // always get their full natural width so they never wrap; then wrapping
  // columns (Name) grow until every value fits on two lines; then fixed
  // columns get a little breathing room; then wrapping columns grow toward
  // one line.
  let remaining = pageW - columns.reduce((sum, c) => sum + c.width, 0);
  const grow = (target: (c: (typeof columns)[number]) => number) => {
    const deficits = columns.map((c) => Math.max(0, target(c) - c.width));
    const need = deficits.reduce((a, b) => a + b, 0);
    if (need <= 0 || remaining <= 0) return;
    const give = Math.min(need, remaining);
    columns.forEach((c, i) => (c.width += give * (deficits[i] / need)));
    remaining -= give;
  };
  grow((c) => (c.wrap ? c.twoLine : c.width));
  grow((c) => (c.wrap ? c.width : c.natural + FIXED_COL_SLACK));
  grow((c) => (c.wrap ? c.natural : c.width));

  // Last resort — only reached if the fixed columns alone are wider than the
  // page. Scale everything proportionally.
  if (remaining < 0) {
    const scale = pageW / (pageW - remaining);
    for (const c of columns) c.width = c.width * scale;
  }

  const totalWidth = columns.reduce((sum, c) => sum + c.width, 0);
  const xStart = PAGE_MARGIN;

  // Pre-measure each body row's height — cells that don't fit horizontally at
  // the (possibly scaled-down) column width wrap to multiple lines, and the
  // whole row grows to match the tallest cell.
  doc.font("Courier").fontSize(CELL_TEXT_SIZE);
  const rowHeights = s.rows.map((row) => {
    let maxContentH = ROW_HEIGHT - 2 * CELL_PAD_Y;
    for (let c = 0; c < columns.length; c++) {
      const text = String(row[c] ?? "");
      if (!text || !columns[c].wrap) continue; // fixed columns are always one line
      const innerW = columns[c].width - 2 * CELL_PAD_X;
      const h = doc.heightOfString(text, { width: innerW });
      if (h > maxContentH) maxContentH = h;
    }
    return maxContentH + 2 * CELL_PAD_Y;
  });

  // --- header row ---
  newPageIfNeeded(doc, HEADER_HEIGHT + (rowHeights[0] ?? ROW_HEIGHT));

  // Track the table top in a local. doc.y gets clobbered by every text() call
  // inside drawCell() (that's how PDFKit advances the cursor), so we can't
  // rely on it later when sizing the outer border.
  let tableTop = doc.y;
  let y = tableTop;
  doc.save();
  doc.rect(xStart, y, totalWidth, HEADER_HEIGHT).fill(HEADER_BG);
  doc.restore();

  doc.font("Inter").fontSize(HEADER_TEXT_SIZE).fillColor(HEADER_FG);
  let x = xStart;
  for (const col of columns) {
    drawCell(doc, col.header, x, y, col.width, HEADER_HEIGHT, col.align);
    x += col.width;
  }
  y += HEADER_HEIGHT;

  // --- body rows ---
  doc.font("Courier").fontSize(CELL_TEXT_SIZE).fillColor("#0f172a");
  for (let r = 0; r < s.rows.length; r++) {
    const rh = rowHeights[r];
    if (y + rh > doc.page.height - PAGE_MARGIN) {
      // Hit page boundary — close out current table border, draw the rule
      // under the header for the segment we just finished, then start a new
      // page and re-render the column header so the table is self-describing
      // across page breaks.
      drawTableBorder(doc, xStart, tableTop, totalWidth, y - tableTop);
      drawHeaderRule(doc, xStart, tableTop + HEADER_HEIGHT, totalWidth);

      doc.addPage();
      tableTop = doc.y;
      y = tableTop;

      doc.save();
      doc.rect(xStart, y, totalWidth, HEADER_HEIGHT).fill(HEADER_BG);
      doc.restore();
      doc.font("Inter").fontSize(HEADER_TEXT_SIZE).fillColor(HEADER_FG);
      let hx = xStart;
      for (const col of columns) {
        drawCell(doc, col.header, hx, y, col.width, HEADER_HEIGHT, col.align);
        hx += col.width;
      }
      y += HEADER_HEIGHT;
      doc.font("Courier").fontSize(CELL_TEXT_SIZE).fillColor("#0f172a");
    }

    // Zebra striping for the body
    if (r % 2 === 1) {
      doc.save();
      doc.rect(xStart, y, totalWidth, rh).fill(ZEBRA_COLOR);
      doc.restore();
      doc.fillColor("#0f172a");
    }

    let cx = xStart;
    for (let c = 0; c < columns.length; c++) {
      drawCell(doc, s.rows[r][c] ?? "", cx, y, columns[c].width, rh, columns[c].align, !!columns[c].wrap);
      cx += columns[c].width;
    }
    y += rh;
  }

  // Outer border around the table — anchored to the captured tableTop,
  // covering the full height (header + all body rows).
  drawTableBorder(doc, xStart, tableTop, totalWidth, y - tableTop);
  drawHeaderRule(doc, xStart, tableTop + HEADER_HEIGHT, totalWidth);

  // Reset both cursors so the next section starts at a known position.
  doc.x = PAGE_MARGIN;
  doc.y = y;
}

/**
 * Narrowest width (≥ MIN_WRAP_COL_W, ≤ max) at which every value fits on at
 * most two lines of body text. Binary-searches on the rendered height.
 */
function twoLineWidth(doc: PDFKit.PDFDocument, values: string[], max: number): number {
  doc.font("Courier").fontSize(CELL_TEXT_SIZE);
  const twoLines = 2 * doc.heightOfString("X") + 0.5;
  const fits = (w: number) =>
    values.every((v) => !v || doc.heightOfString(v, { width: w - 2 * CELL_PAD_X }) <= twoLines);
  let lo = Math.min(MIN_WRAP_COL_W, max);
  let hi = max;
  if (fits(lo)) return lo;
  while (hi - lo > 1) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return hi;
}

function drawHeaderRule(doc: PDFKit.PDFDocument, x: number, y: number, w: number) {
  doc.save().strokeColor(RULE_COLOR).lineWidth(0.5);
  doc.moveTo(x, y).lineTo(x + w, y).stroke();
  doc.restore();
}

function drawTableBorder(doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number) {
  doc.save().strokeColor(RULE_COLOR).lineWidth(0.5);
  doc.rect(x, y, w, h).stroke();
  doc.restore();
}

function drawCell(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  w: number,
  h: number,
  align: Align,
  wrap = false
) {
  const innerX = x + CELL_PAD_X;
  const innerW = w - 2 * CELL_PAD_X;
  doc.text(String(text), innerX, y + CELL_PAD_Y, {
    width: innerW,
    align,
    lineBreak: wrap,
  });
}

function newPageIfNeeded(doc: PDFKit.PDFDocument, needed: number): boolean {
  if (doc.y + needed > doc.page.height - PAGE_MARGIN) {
    doc.addPage();
    return true;
  }
  return false;
}

const NUMERIC_RE = /^-?\d+(\.\d+)?$/;
function isNumericish(v: unknown): boolean {
  if (v === null || v === undefined || v === "") return true; // don't penalize blanks
  if (typeof v === "number") return true;
  const s = String(v).trim();
  return NUMERIC_RE.test(s) || /^\d+:\d{2}\.\d{1,3}$/.test(s); // race times count as numeric
}


async function ensureGenderResults(race: string, season: string) {
  const exists = await runQuery<{ num_records: number | bigint }>(gender.q_gender_results_exist(race));
  if (Number(exists[0]?.num_records ?? 0) <= 0) {
    await runStatement(gender.q_insert_results_by_gender(race, season));
  }
}

async function ensureClassResults(race: string, season: string) {
  const exists = await runQuery<{ num_records: number | bigint }>(classQ.q_class_results_exist(race));
  if (Number(exists[0]?.num_records ?? 0) <= 0) {
    await runStatement(classQ.q_class_insert(race, season));
  }
}

async function ensureOverallResults(race: string) {
  const exists = await runQuery<{ num_records: number | bigint }>(overall.q_overall_results_exist(race));
  if (Number(exists[0]?.num_records ?? 0) <= 0) {
    await runStatement(overall.q_insert_overall_results(race));
  }
}

async function ensureTeamResults(race: string, season: string) {
  const exists = await runQuery<{ num_records: number | bigint }>(team.q_team_results_exist(race));
  if (Number(exists[0]?.num_records ?? 0) <= 0) {
    await runStatement(team.q_insert_teams(race, season));
  }
}

router.post("/regenerate", async (req, res, next) => {
  try {
    const race = String(req.body.race ?? "");
    const season = String(req.body.season ?? "");
    if (!race || !season) return res.status(400).json({ error: "race and season required" });

    // Run each insert independently so one failure doesn't block the others.
    // Each result table's view query reads max(insert_ts), so newly inserted rows
    // become canonical for downstream queries.
    const tables: Array<{ key: string; sql: Query; countSql: Query }> = [
      {
        key: "results_by_gender",
        sql: gender.q_insert_results_by_gender(race, season),
        countSql: gender.q_gender_results_exist(race),
      },
      {
        key: "results_by_class",
        sql: classQ.q_class_insert(race, season),
        countSql: classQ.q_class_results_exist(race),
      },
      {
        key: "results_overall",
        sql: overall.q_insert_overall_results(race),
        countSql: overall.q_overall_results_exist(race),
      },
      {
        key: "team_results",
        sql: team.q_insert_teams(race, season),
        countSql: team.q_team_results_exist(race),
      },
    ];

    const result: Array<{ table: string; status: "ok" | "error"; rows?: number; error?: string }> = [];
    for (const t of tables) {
      try {
        const before = Number(
          (await runQuery<{ num_records: number | bigint }>(t.countSql))[0]?.num_records ?? 0
        );
        await runStatement(t.sql);
        const after = Number(
          (await runQuery<{ num_records: number | bigint }>(t.countSql))[0]?.num_records ?? 0
        );
        result.push({ table: t.key, status: "ok", rows: after - before });
      } catch (err) {
        result.push({
          table: t.key,
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    const anyError = result.some((r) => r.status === "error");
    res.status(anyError ? 207 : 200).json({ ok: !anyError, tables: result });
  } catch (err) {
    next(err);
  }
});

router.get("/by-gender", async (req, res, next) => {
  try {
    const race = String(req.query.race ?? "");
    const season = String(req.query.season ?? "");
    if (!race || !season) return res.status(400).json({ error: "race and season required" });

    await ensureGenderResults(race, season);
    const groups = await runQuery<{ gender_header: string; gender: string }>(gender.q_get_genders(race));

    const sections: Section[] = [];
    for (const g of groups) {
      const rows = await runQuery<Record<string, unknown>>(gender.q_select_results_by_gender(race, g.gender));
      sections.push({
        title: `${g.gender_header} — Overall Individual Results`,
        columns: [
          { header: "Place", align: "right" },
          { header: "Name", align: "left", wrap: true },
          { header: "Class", align: "right" },
          { header: "Gender", align: "left" },
          { header: "Run 1", align: "right" },
          { header: "Run 2", align: "right" },
          { header: "Combined", align: "right" },
          { header: "WC Points", align: "right" },
          { header: "Race Points", align: "right" },
        ],
        rows: rows.map((r) => [
          fmt(r.race_rank_by_gender),
          fmt(r.name),
          fmt(r.class),
          fmt(r.gender),
          fmt(r.run1),
          fmt(r.run2),
          fmt(r.total),
          fmt(r.worldcup_points_by_gender),
          fmt(r.race_points),
        ]),
      });
    }

    streamPdf(res, "gender_results.pdf", race, "Results by Gender", sections);
  } catch (err) {
    next(err);
  }
});

router.get("/by-class", async (req, res, next) => {
  try {
    const race = String(req.query.race ?? "");
    const season = String(req.query.season ?? "");
    if (!race || !season) return res.status(400).json({ error: "race and season required" });

    await ensureClassResults(race, season);
    const classes = await runQuery<{ gender_header: string; gender: string; raceclass: number | string }>(
      classQ.q_class_list(race)
    );
    const medals = await runQuery<{
      total_medals: number | bigint;
      total_gold: number | bigint;
      total_silver: number | bigint;
      total_bronze: number | bigint;
    }>(classQ.q_medals_list(race));
    const m = medals[0];

    const sections: Section[] = [];
    if (m) {
      sections.push({
        title: `${Number(m.total_medals)} Medals Needed — ${Number(m.total_gold)} Gold · ${Number(
          m.total_silver
        )} Silver · ${Number(m.total_bronze)} Bronze`,
        titleOnly: true,
        columns: [],
        rows: [],
      });
    }
    for (const c of classes) {
      const rows = await runQuery<Record<string, unknown>>(
        classQ.q_class_results(race, c.gender, String(c.raceclass))
      );
      sections.push({
        title: `${c.gender_header} Class ${c.raceclass} Results`,
        columns: [
          { header: "Place", align: "right" },
          { header: "Name", align: "left", wrap: true },
          { header: "Class", align: "right" },
          { header: "Gender", align: "left" },
          { header: "Run 1", align: "right" },
          { header: "Run 2", align: "right" },
          { header: "Combined", align: "right" },
          { header: "WC Points", align: "right" },
          { header: "Race Points", align: "right" },
        ],
        rows: rows.map((r) => [
          fmt(r.race_rank_by_gender_class),
          fmt(r.name),
          fmt(r.class),
          fmt(r.gender),
          fmt(r.run1),
          fmt(r.run2),
          fmt(r.total),
          fmt(r.worldcup_points_by_gender_class),
          fmt(r.race_points),
        ]),
      });
    }

    streamPdf(res, "class_results.pdf", race, "Results by Age Class", sections);
  } catch (err) {
    next(err);
  }
});

router.get("/overall", async (req, res, next) => {
  try {
    const race = String(req.query.race ?? "");
    const season = String(req.query.season ?? "");
    if (!race || !season) return res.status(400).json({ error: "race and season required" });

    await ensureOverallResults(race);
    const rows = await runQuery<Record<string, unknown>>(overall.q_select_overall_results(race));
    const sections: Section[] = [
      {
        title: "Overall Results",
        columns: [
          { header: "Place", align: "right" },
          { header: "Name", align: "left", wrap: true },
          { header: "Class", align: "right" },
          { header: "Gender", align: "left" },
          { header: "Run 1", align: "right" },
          { header: "Run 2", align: "right" },
          { header: "Combined", align: "right" },
        ],
        rows: rows.map((r) => [
          fmt(r.race_rank_overall),
          fmt(r.name),
          fmt(r.class),
          fmt(r.gender),
          fmt(r.run1),
          fmt(r.run2),
          fmt(r.total),
        ]),
      },
    ];
    streamPdf(res, "overall_results.pdf", race, "Overall Results", sections);
  } catch (err) {
    next(err);
  }
});

router.get("/by-team", async (req, res, next) => {
  try {
    const race = String(req.query.race ?? "");
    const season = String(req.query.season ?? "");
    if (!race || !season) return res.status(400).json({ error: "race and season required" });

    await ensureTeamResults(race, season);
    const teams = await runQuery<{
      team: string;
      team_rank: number | bigint;
      team_total: string;
      points: number | bigint;
    }>(team.q_teams_list(race));

    const sections: Section[] = [];
    for (const t of teams) {
      const rows = await runQuery<Record<string, unknown>>(team.q_team_results(race, t.team));
      sections.push({
        title: `Rank ${Number(t.team_rank)}: ${t.team}, Total Time: ${t.team_total}, ${Number(t.points)} Points`,
        columns: [
          { header: "Name", align: "left", wrap: true },
          { header: "Class", align: "right" },
          { header: "Gender", align: "left" },
          { header: "Run 1", align: "right" },
          { header: "Run 2", align: "right" },
          { header: "Total", align: "right" },
          { header: "Rank", align: "right" },
          { header: "Count Score", align: "right" },
        ],
        rows: rows.map((r) => [
          fmt(r.name),
          fmt(r.class),
          fmt(r.gender),
          fmt(r.run1_adjusted),
          fmt(r.run2_adjusted),
          fmt(r.total_adjusted),
          fmt(r.ranking),
          fmt(r.counting_score),
        ]),
      });
    }

    streamPdf(res, "teams_results.pdf", race, "Team Results", sections);
  } catch (err) {
    next(err);
  }
});

export default router;
