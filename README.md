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

- Website: http://localhost:5173
- Admin panel: http://localhost:5174/admin/
- API: http://localhost:4000/api/v1/health/ready

To change settings, copy `.env.example` to `.env` in this folder. Every variable is explained there.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Backend, website and admin with reload |
| `npm run build` | Build all three |
| `npm start` | Run the built backend, which serves everything. Defaults to `NODE_ENV=production` |
| `npm run lint` | ESLint, warnings fail |
| `npm run typecheck` | TypeScript in strict mode |
| `npm test` | All tests; the backend uses a real temporary MongoDB |

## Production

1. Set the variables marked `[required in production]` in `.env` or the real environment.
   Startup stops and names any that are missing.
2. `npm ci`, `npm run build`, `npm start`.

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
    website/src/ and admin/src/
      api/           API client and queries
      components/    layout, error boundary, shared parts
      pages/         one component per page
      routes.tsx     route table
      styles.css     design tokens as CSS variables

Every API error has the form
`{ "error": { "code", "message", "details?", "requestId" } }`, and `requestId` matches the
`X-Request-Id` header and the server log.
