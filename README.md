# Mid-Atlantic Masters Results — React + Express port

A full port of the Streamlit `mamasters-resultsapp` to a React frontend backed by a small Express API. The SQL queries against MotherDuck are preserved verbatim from the original Python modules; the API layer just wraps them.

## Stack

- **Backend** — Node 22 + Express + TypeScript, MotherDuck via `@duckdb/node-api`, sessions via `express-session`, file uploads via `multer`, race-result PDFs via `pdfkit`, S3 archive via `@aws-sdk/client-s3`.
- **Frontend** — Vite + React + TypeScript, Tailwind CSS, shadcn-style primitives (Radix), TanStack Query, React Router.

## Layout

```
backend/
  src/
    queries/      # SQL strings ported from gender_queries.py, class_queries.py, …
    routes/       # Express routers (auth, results, team, racer, season, admin, pdfs, dive)
    lib/          # MotherDuck client, S3 helper, BigInt-safe JSON serializer
    middleware/   # role-based auth guards
    index.ts
frontend/
  src/
    components/   # Layout, DataTable, SeasonRaceFilters, Disclosure, ui/* (shadcn)
    pages/        # 14 pages — one per Streamlit route
    lib/          # api client, auth context
    App.tsx       # routes
```

## Setup

```bash
# from repo root
npm run install:all                # installs root, backend, frontend deps
cp .env.example backend/.env       # then edit backend/.env and set RACING_MD_TOKEN
npm run dev                        # starts both servers concurrently
# → API   on http://localhost:4000
# → app   on http://localhost:5173
```

Vite proxies `/api/*` to the API, so the frontend talks to the API on the same origin.

## Required env vars (backend/.env)

| Var | Purpose | Required for |
| --- | --- | --- |
| `RACING_MD_TOKEN` | MotherDuck token for the `mamasters` database | All read endpoints |
| `APP_PASSWORD` | Admin password | `/api/auth/login` (Admin role) |
| `BOARD_PASSWORD` | Board password | `/api/auth/login` (Board role) |
| `SESSION_SECRET` | Express session signing key | All authenticated routes |
| `AWS_KEY` / `AWS_SECRET` / `S3_BUCKET` | S3 staging for uploaded race XML / members CSV | Admin upload pages |
| `CONNOR_MD_PROD_TOKEN` / `CONNOR_MD_PROD_USER` / `DIVE_ID` | MotherDuck Dive embed | Board's "Season Statistics" page |

If S3 or Dive vars are unset, those specific features return a clear error; the rest of the app keeps working.

## Auth model

Mirrors the Streamlit app — a single password challenge resolves to one of three roles:

- `Admin` (full data tools + reports)
- `Board` (Season Statistics + reports)
- `null` (public — read-only race + season reports)

Anonymous visitors land on `/results` directly; admins/board members log in at `/login`.

## Page map

| Route | Original Streamlit page | Role |
| --- | --- | --- |
| `/results` | `reports/results_by_gender.py` | public |
| `/team` | `reports/team_scoring.py` | public |
| `/racer` | `reports/racer_lookup.py` | public |
| `/pa-cup` | `reports/pa_cup.py` | public |
| `/finals-ability` | `reports/results_by_ability_class.py` | public |
| `/season/by-gender` | `reports/season_by_gender.py` | public |
| `/season/by-class` | `reports/season_by_class.py` | public |
| `/season/by-team` | `reports/season_by_team.py` | public |
| `/admin` | `tools/homepage.py` | Admin |
| `/admin/upload-results` | `tools/upload_results.py` | Admin |
| `/admin/upload-members` | `tools/upload_members.py` | Admin |
| `/admin/update-schedule` | `tools/update_schedule.py` | Admin |
| `/admin/race-pdfs` | `tools/race_pdfs.py` | Admin |
| `/board/season-statistics` | `reports/dive.py` | Board / Admin |

## Notes on parity

- SQL is copy-pasted from the Python modules so query semantics match exactly. Placeholders (`{selected_option}`, `{gender}`, etc.) are interpolated in TS rather than via Python `str.format`.
- DuckDB returns BigInts for INT64 columns; `lib/format.ts` converts those (and `Date`) so JSON responses are predictable on the frontend.
- The Streamlit `dsqs.py` page imports queries that don't exist in `ingestion_queries.py`; it isn't registered in `mamasters.py` either, so it appears to be deprecated. It is not ported.
- `overall_queries_old.py` and `reports/iron_man.py` / `reports/results_by_class.py` are likewise unused and not ported.
- The PDF generator uses `pdfkit` with a Courier-family font, producing a layout similar to the original FPDF + Consolas reports.
