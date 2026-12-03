# Store

An ecommerce store in one repository, deployed as one Node process.

| Folder | What it is | Address in production |
|---|---|---|
| `website/` | Customer website (React, Vite, Tailwind CSS) | `/` |
| `admin/` | Admin panel (React, Vite, Tailwind CSS) | `/admin` |
| `backend/` | API (Express, Mongoose); also serves both apps in production | `/api/v1` |

## Setup

Requires Node 22.12 or later.

    npm ci
    npm run dev

No `.env` file or MongoDB installation is needed for development. With `MONGODB_URI` unset, the
backend starts a temporary in-memory MongoDB replica set. The first run downloads the MongoDB
binary, which can take a few minutes; until it finishes the apps show a retry message. Data in
the temporary database is lost whenever the backend restarts, including after a code change.

When `.env` sets `MONGODB_URI`, `npm run dev` connects to that database. Use `npm run dev:local` to
stay on the temporary one; it ignores `MONGODB_URI` on every shell and is refused in production.

- Website: http://localhost:5173
- Admin panel: http://localhost:5174/admin/
- Local sign-in: without keys the server log prints the customer's code, the reset link and, with
  `npm run dev:local`, the admin email and password (new at each start)
- API: http://localhost:4000/api/v1/health/ready

The temporary database is filled with a sample catalogue. `npm run seed` adds the same samples to a
local MongoDB given by `MONGODB_URI`; it changes nothing that exists, refuses production, and refuses
any other database unless given `--allow-remote --database=<exact name>`.

To change settings, copy `.env.example` to `.env` in this folder. Every variable is explained there.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Backend, website and admin with reload |
| `npm run dev:local` | The same, always on the temporary database |
| `npm run build` | Build all three |
| `npm start` | Run the built backend, which serves everything. Defaults to `NODE_ENV=production` |
| `npm run lint` | ESLint, warnings fail |
| `npm run typecheck` | TypeScript in strict mode |
| `npm test` | All tests; the backend uses a real temporary MongoDB |
| `npm run e2e` | Journeys of customers and the owner in the installed Chrome, on the built apps. Build first. `E2E_BROWSER=msedge` takes Edge |
| `npm run preflight` | Checks configuration, services and database of a production start. Prints no secret |
| `npm run create-indexes`, `npm run create-admin` | Once for a new database |
| `npm run backup -- <folder>` | Writes the whole database, as it is at one moment, into a new folder |
| `npm run verify-backup -- <backup>` | Compares a backup with its checksums |
| `npm run restore -- <backup> --database=<exact name>` | Fills an empty database |

## Production

`LAUNCH.md` is the owner's list, `docs/DEPLOY.md` has the commands: server or Docker, proxy, TLS, updates, backups, watching.
In short: fill in `.env`, then `npm ci`, `npm run build`, `npm run create-indexes`, `npm run create-admin`, `npm run preflight`, `npm start`.

Changing a value needs a restart, not a rebuild: the browser apps load their settings from
`GET /api/v1/config/public`, an explicit allowlist in `backend/src/modules/public-config/`.
Behind a reverse proxy, set `TRUST_PROXY` so that rate limits apply to the real client address.

## Structure

    backend/src/
      main.ts        start and clean shutdown
      app.ts         the Express app
      config/        environment validation
      database/      connection, retry, temporary development database
      http/          security headers, logging, limits, errors, serving the apps
      modules/       one folder per feature: routes handle HTTP, services hold the logic
    website/src/shared/   used by both apps as @shared: API client, UI components, design tokens
    website/src/ and admin/src/
      layout/        header, footer, sidebar
      pages/         one component per page
      fixtures/      invented development data, absent from production builds
      route-map.ts   every route the layout links to
      routes.tsx     route table

Shared code never imports app code, and neither app imports the other: ESLint enforces the first and
both directions of the second, and every build ends by checking the bundles.
In development, http://localhost:5173/dev/components shows every shared component.

Every API error has the form
`{ "error": { "code", "message", "details?", "requestId" } }`, and `requestId` matches the
`X-Request-Id` header and the server log.
