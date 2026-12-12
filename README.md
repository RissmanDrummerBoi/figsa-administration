# FIGSA Organisation Database and Membership App

Administration system for the Federation of Indigenous Games South Africa
(FIGSA). It covers membership, the nine provincial structures, districts and
municipalities, sporting codes → teams → players, events and results, payments
and receipts, reports and system administration.

The app is a Django REST API with a React single-page frontend. The same build
works in a desktop browser, on Android and on iPhone; the PWA manifest allows
it to be installed to a home screen.

## Status and unverified content

This repository is a working application, but several organisation-specific
details have **not** been confirmed by FIGSA and must be reviewed before
official use:

- **Membership fee:** fixed at **R20 once-off per 12-month term**, as supplied.
  It is read-only in the app.
- **Standard registration fees:** **R100 per player**, **R1,000 per team** and
  **R10,000 per organisation/affiliation**, as supplied. They are editable by
  the Super Administrator under **System administration → Organisation** and
  act as the default whenever a sporting code or provincial registration does
  not set its own fee. A code or province can still override them.
- **Games and activities list:** the provisional names in migration
  `0003_provisional_games.py` were transcribed from a supplied photograph and
  may be misspelled or incomplete. They are created as ordinary sporting codes
  without fees and are labelled provisional in their description. Confirm,
  rename or deactivate them in **Sporting codes**.
- **Competition settings and ratings:** the levels and columns shown on the
  Events page are a structure transcribed from a supplied sheet. No budgets,
  points or prizes have been entered because the source values could not be
  read reliably. Confirm the source document before configuring them.
- **Logo and branding:** the colours, logo and PWA icons in
  `frontend/public/brand/*` are derived from the FIGSA logo file supplied for
  this project. Confirm that the organisation has approved their use before
  publishing, and replace the raster copy with approved vector artwork if
  available.
- **Wording, links and contact details:** no official FIGSA wording, links,
  email addresses or phone numbers are asserted. Support details are blank or
  example values and must be configured before publication.

## Features

- Email/password sign-in. Exactly one active Super Administrator; one
  Provincial Administrator per province (additional provincial accounts are
  allowed by the model, but each is scoped to its province).
- Province-scoped access: provincial administrators only see members, teams,
  players, events, registrations and payments in their own province.
- Membership register with search, filters, CSV export, activation and
  deactivation, renewal, a 12-month expiry date, foreign-national passport
  support and printable digital membership cards.
- Public registration portal at `/register` for players, teams and
  organisations. A registrant receives a reference number and can use it with
  their email or phone number to check whether the profile is active and which
  competition level has been assigned.
- Sporting codes with optional national fees, per-province registrations and
  provincial fee overrides. Blank fees fall back to the standard registration
  prices (player R100, team R1,000, organisation R10,000).
- Teams registered under a code, and players registered under a team. Team and
  player registration fees and payment status are tracked separately from
  membership fees.
- Events, fixtures, results and automatically calculated standings.
- Live scoreboard: a fixture can be marked Live with the current score and an
  optional clock. Scoring can be a single aggregate total (goals, points, runs)
  or sets/periods won, with a period-by-period breakdown shown on the board.
  Live matches refresh automatically on the Scores, event and public pages.
- Optional public scoreboard: an event can be published read-only at `/live`
  without a sign-in. Only team names, fixtures and scores are exposed — never
  member or player records.
- Payments with generated receipt numbers, printable receipts, voiding instead
  of editing or deleting, and revenue/outstanding reports.
- Audit trail, administrator management, organisation settings and a JSON
  backup of the database.
- Responsive layout and installable PWA metadata for phones and desktops.

## Technology

| Part | Stack |
| --- | --- |
| Backend | Django 6.1, Django REST Framework 3.18, SQLite, session auth + CSRF |
| Frontend | React 19, TypeScript, Vite 7, React Router 7, plain CSS |
| Serving | Vite in development; Django serves `frontend/dist` in production, or both are built as Vercel Services |

The HTTP boundary uses camelCase JSON for the React client. Django models and
serializers stay in snake_case.

## Requirements

- Python 3.12 or newer
- Node.js 22.12 or newer (required by Vitest 5)
- npm

## Setup

From the repository root:

```bat
python -m pip install -r backend\requirements.txt
python backend\manage.py migrate
```

Install and build the frontend:

```bat
npm run install:frontend
npm run build
```

### Create the first administrator

Either open the app and use the first-run setup screen, or seed demo data (see
below). The setup screen is only available while no administrator accounts
exist.

### Demo data

The demo command refuses to run when members already exist unless `--force` is
passed. It creates fictional people, teams, results and illustrative fees.

```bat
python backend\manage.py seed_demo
```

Demo accounts (password for all):

| Role | Email | Password |
| --- | --- | --- |
| Super Administrator | `super@figsa.local` | `FigsaDemo2026!` |
| Provincial Administrator | `<province-slug>@figsa.local` e.g. `gauteng@figsa.local` | `FigsaDemo2026!` |

Demo data is fictional. Do not use it as the official register.

## Running in development

Start Django:

```bat
python backend\manage.py runserver 127.0.0.1:8000
```

Start Vite in a second terminal:

```bat
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to Django. The React router
handles client-side routes, so do not open a route directly from the Vite
server without the SPA fallback (Vite provides it automatically).

If Django reports a CSRF failure, make sure both `http://localhost:5173` and
`http://127.0.0.1:5173` are in `FIGSA_CSRF_TRUSTED_ORIGINS` (they are by
default in development).

## Running from a single process

After `npm run build`, Django serves the compiled SPA and the API on the same
origin:

```bat
python backend\manage.py runserver 127.0.0.1:8000
```

Open `http://127.0.0.1:8000`. This is the recommended way to smoke-test the
production build locally.

## Deployment checklist

The app can run as a single Django service: build the frontend, then run Django
with `FIGSA_DEBUG=0` behind HTTPS. The SQLite database and `.secret_key` must be
on persistent storage. It can also be deployed to Vercel, which builds the
frontend and backend together (see below).

1. Build the frontend with `npm ci --prefix frontend && npm run build`.
2. Set `FIGSA_DEBUG=0`, `FIGSA_SECRET_KEY`, `FIGSA_ALLOWED_HOSTS` (for example
   `figsa.example.org`) and `FIGSA_CSRF_TRUSTED_ORIGINS`
   (`https://figsa.example.org`).
3. Run `python backend/manage.py migrate --noinput` and
   `python backend/manage.py collectstatic --noinput` (only Django admin static
   files need collecting).
4. Create the first administrator through the app's first-run setup screen, or
   run `python backend/manage.py createsuperuser` for the Django admin.
5. Do **not** run `seed_demo` on the production database. If demo data was used,
   remove it and change every demo password.
6. Back up `backend/db.sqlite3`, `.secret_key` and uploaded media to encrypted
   storage, and restrict access. The JSON backup endpoint contains personal
   data and is for administrators only.
7. Serve the process with a production WSGI/ASGI server (for example
   `uvicorn config.asgi:application`) behind a TLS-terminating reverse proxy.
   Keep `FIGSA_BEHIND_TLS_PROXY=1` so secure cookies are used.
8. Confirm the `/live` board only shows events that have publication enabled,
   and review every event's **Public scoreboard** switch before launch.

The GitHub Actions workflow runs the backend suite, frontend unit tests and
build, and the Playwright suite on every push to `main` and every pull request.
Use it as the release gate before deploying.

For a real deployment use an ASGI server, for example:

```bat
uvicorn config.asgi:application --host 0.0.0.0 --port 8000
```

Run that command from the `backend` directory. Set `FIGSA_DEBUG=0` and
configure `FIGSA_ALLOWED_HOSTS` and `FIGSA_CSRF_TRUSTED_ORIGINS`. Django admin
static files are served by WhiteNoise after `collectstatic`; the React build
itself is served by the app.

### Deploying to Vercel (frontend and backend together)

The root `vercel.json` uses [Vercel Services](https://vercel.com/docs/services)
so one project builds and serves both parts of the repository:

- `frontend/` is built with the Vite preset and serves the React app, with a
  single-page-app fallback for routes such as `/register` and `/live`.
- `backend/` is built with the Django preset. `/api/*`, `/admin/*` and
  `/static/*` are routed to it, and the Django build runs `collectstatic` and
  `migrate --noinput` before deployment.

To deploy:

1. Import the repository into Vercel and keep the project root at the
   repository root (do not set a Vercel Root Directory).
2. Add a persistent PostgreSQL database (Vercel Postgres, Neon, Supabase or
   similar) and make sure its connection string is exposed as `DATABASE_URL`
   or `POSTGRES_URL`. The Neon integration in the Vercel Marketplace is
   supported as-is: it prefixes variables with the project name (for example
   `FIGSA_DB_DATABASE_URL`), and the settings read both the pooled URL for
   requests and the unpooled URL for migrations. SQLite is **not** persistent
   on Vercel: the serverless filesystem is discarded between requests and
   deployments.
3. Set the environment variables `FIGSA_DEBUG=0` and
   `FIGSA_SECRET_KEY=<random value>`. Generate a key with:
   `python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"`.
4. Deploy. `VERCEL_URL` and `VERCEL_PROJECT_PRODUCTION_URL` are accepted as
   hosts automatically. If you use a custom domain, add it to
   `FIGSA_ALLOWED_HOSTS` and `https://<domain>` to
   `FIGSA_CSRF_TRUSTED_ORIGINS`.
5. Create the first administrator through the app's first-run setup screen.
   Do not run `seed_demo` against the production database.
6. Keep database backups. Uploaded files are not used by the app, but the
   database contains personal membership data and must be protected.

WhiteNoise is installed and enabled for production, so the Django admin keeps
its styles and scripts on Vercel. The app does not send membership emails yet.
Django's admin password-reset does use SMTP in production when
`FIGSA_EMAIL_HOST`, `FIGSA_EMAIL_PORT`, `FIGSA_EMAIL_USER`,
`FIGSA_EMAIL_PASSWORD`, `FIGSA_EMAIL_USE_TLS` and `FIGSA_DEFAULT_FROM_EMAIL`
are configured; otherwise it uses the console backend in development.

The current production deployment is
<https://figsa-administration-bbu8.vercel.app>.

The PostgreSQL driver (`psycopg`) is included in `backend/requirements.txt`,
and `backend/.python-version` pins the Python version used by Vercel.

## Live scores, periods and the public board

Live matches are ordinary fixtures with the status set to **Live**. The score
fields are required when a fixture is live (enter `0–0` when no score has been
recorded yet), and the optional clock accepts sport-neutral text such as `35'`
or `Half-time`.

1. Open **Scores and results** and add or edit a fixture.
2. Choose a **scoring method**:
   - **Single total** for goals, points or runs. Optional period scores must add
     up to the match totals.
   - **Sets / periods won** for sports such as volleyball, tennis or squash. Add
     each set/quarter/inning; the match total is the number of periods won.
3. Enter the scores, optionally add the clock, and set the status to **Live**.
4. The live scoreboard at the top of the page, the event page and the public
   board update every 15 seconds while visible. Use **Pause** to stop polling
   and **Refresh** to update immediately.
5. Set the status to **Completed** when the final score is known. The result
   then moves to standings and latest results.

Period names are configurable (for example `Set`, `Quarter`, `Innings`), and the
period breakdown appears under the overall score wherever the fixture is shown.

### Public scoreboard (explicit opt-in)

Each event has a **Public scoreboard** switch, off by default. When switched on,
that event's fixtures, team names, scores, stages, venues and period breakdowns
are published read-only at `/live` with **no sign-in**. No member or player
records, contact details or identity numbers are included.

- The public page polls `GET /api/public/live-scores/` (optionally filtered with
  `?eventId=` and `?codeId=`). It is throttled to 60 requests per minute per
  client and only returns matches belonging to events with publication enabled.
- Turning the switch off removes the event from the public feed immediately.
- The administrator board still requires sign-in, and provincial administrators
  only see matches for events in their own province.
- Results are provisional until the tournament office confirms them; correct a
  score by editing the fixture.

The demo seed command creates a clearly labelled **Live Scoreboard Demo** event
with publication enabled, an aggregate live match with periods and a completed
sets-based match. No external score-feed provider is configured because none was
specified; live scores are entered by administrators.

## Configuration

Environment variables (all optional in development):

| Variable | Purpose | Default |
| --- | --- | --- |
| `FIGSA_SECRET_KEY` | Django secret key (required when `FIGSA_DEBUG=0`) | generated into `.secret_key` in development only |
| `FIGSA_DEBUG` | `1` enables debug; set `0` in production | `1` |
| `FIGSA_ALLOWED_HOSTS` | Comma-separated host names | `*` in debug; `*.vercel.app` plus Vercel hostnames in production |
| `FIGSA_CSRF_TRUSTED_ORIGINS` | Comma-separated trusted origins | localhost/127.0.0.1 ports in development; Vercel hosts added automatically |
| `FIGSA_DATABASE_URL`, `DATABASE_URL` or `POSTGRES_URL` | PostgreSQL connection URL | unset; SQLite is used |
| `FIGSA_DB_SSLMODE` | PostgreSQL SSL mode when the URL has no `sslmode` parameter | `require` |
| `FIGSA_DB_PATH` | SQLite database path (when no PostgreSQL URL is set) | `backend/db.sqlite3` |
| `FIGSA_INSECURE_COOKIES` | Set `1` to allow non-secure cookies when debug is off | `0` |
| `FIGSA_BEHIND_TLS_PROXY` | Set `0` if not behind a TLS-terminating proxy | `1` |
| `FIGSA_EMAIL_HOST` | SMTP host when debug is off | `localhost` |
| `FIGSA_EMAIL_PORT` | SMTP port | `25` |
| `FIGSA_EMAIL_USER`, `FIGSA_EMAIL_PASSWORD` | SMTP credentials | unset |
| `FIGSA_EMAIL_USE_TLS` | Set `1` to use STARTTLS | `0` |
| `FIGSA_DEFAULT_FROM_EMAIL` | Sender address for outgoing mail | `noreply@figsa.local` |

## Tests

```bat
python backend\manage.py test figsa
npm run test:frontend
npm run build
npm run test:e2e
```

- **Backend:** 66 Django tests covering authentication, scoping, membership,
  codes, teams, players, payments, events, period scoring, the public
  scoreboard, public registration and lookup, reports and administration.
- **Frontend unit tests:** Vitest with React Testing Library and jsdom. They
  cover the period breakdown, the authenticated and public live boards, the
  public `/live` page and the public API request format.
- **End-to-end:** Playwright runs the built app against a seeded demo database
  and checks the public board, sign-in, the scores page and narrow-screen
  layout on desktop, Android and iPhone-sized viewports.

For the end-to-end suite locally, make sure the database is migrated and seeded,
build the frontend, and install the browser once:

```bat
python backend\manage.py migrate
python backend\manage.py seed_demo
npm run build
npm --prefix frontend exec playwright install chromium
npm run test:e2e
```

Playwright starts `python backend/manage.py runserver 127.0.0.1:8000` itself
unless a server is already running. Demo credentials are
`super@figsa.local` / `FigsaDemo2026!`.

GitHub Actions runs the workflow in `.github/workflows/ci.yml` on every push to
`main` and every pull request: backend checks and tests, frontend typecheck,
unit tests and production build, then the Playwright suite. The workflow also
fails if a model change has no committed migration. Playwright reports and
traces are uploaded when the end-to-end job fails.

## Privacy and security

- Personal data is restricted to authenticated administrators. Provincial
  administrators are scoped to their province at the queryset level.
- The app stores identity numbers, addresses and contact details. Treat the
  SQLite file and the JSON backup as confidential. Restrict file permissions,
  encrypt backups and delete copies that are no longer required.
- Payments and receipts are append-only: a mistake is corrected by voiding the
  original and recording a replacement.
- Change the demo passwords immediately. Remove demo data before real use.
- Serve the app over HTTPS in production and keep Django, DRF and npm
  dependencies up to date.

## Android, iPhone and desktop

- **Desktop:** use the site in any modern browser.
- **Android:** Chrome can install the PWA from the manifest.
- **iPhone/iPad:** Safari's "Add to Home Screen" uses the manifest and
  apple-touch icon.
- A native store build is not included. The responsive web app and PWA are the
  portable baseline.

## Importing into Replit

This repository is not tied to Replit. If you import it:

1. Use a Python + Node template and upload/import this folder.
2. Install `backend/requirements.txt` and run `npm run install:frontend`.
3. Run `python backend/manage.py migrate`, then `npm run build`.
4. Start Django on `0.0.0.0:8000` and expose that port.
5. Set `FIGSA_ALLOWED_HOSTS` and `FIGSA_CSRF_TRUSTED_ORIGINS` to the Replit
   preview domain.

The previous Replit project and preview link could not be verified from this
environment; do not assume they match this code.

## Project layout

```
backend/
  config/            Django settings, URLs and SPA serving
  figsa/             models, serializers, views, permissions, tests
  figsa/migrations/  schema and reference data (including provisional games)
  figsa/management/  seed_demo command
  requirements.txt   backend dependencies
  .python-version    Python version used by Vercel
frontend/
  public/            brand assets, manifest, icons, robots.txt
  src/               React app, pages, forms, styles and unit tests
  e2e/               Playwright end-to-end tests
  dist/              production build (generated)
vercel.json          Vercel Services build and routing for both parts
.github/workflows/   CI: backend, frontend and end-to-end tests
```

## Licence and ownership

No licence is granted by this repository. Confirm ownership, branding and
publication terms with FIGSA before distributing the app or its data.
