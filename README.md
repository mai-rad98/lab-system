# Lab System

Laboratory information system for private labs in Botswana, with a portal for the doctors who send them requests.

- Design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Progress checklist: [docs/PROGRESS.md](docs/PROGRESS.md)

## Stack

`apps/api` (Express + MongoDB, TypeScript) · `apps/web` (React + Vite + Mantine) · `packages/shared` (Zod schemas, enums and validators used by both)

## Getting started

Requirements: Node 20+ and Docker (for MongoDB and Mailpit).

```bash
npm install
docker compose up -d          # MongoDB on 27017, Mailpit on http://localhost:8025
cp apps/api/.env.example apps/api/.env   # already created in development
npm run seed                  # ICD-10, tariffs, super-admin, demo lab + medical aid prices
npm run dev                   # API on :4000, web on http://localhost:5173
```

Invite and password-reset emails appear in Mailpit at http://localhost:8025.

### Demo logins (after `npm run seed`)

| Role                           | Email                          | Password      |
| ------------------------------ | ------------------------------ | ------------- |
| Platform super-admin           | superadmin@labsystem.local     | ChangeMe12345 |
| Lab admin (Demo Labs)          | admin@demo.labsystem.local     | Demo12345678  |
| Scientist                      | scientist@demo.labsystem.local | Demo12345678  |
| Scientist with verifier rights | verifier@demo.labsystem.local  | Demo12345678  |

The super-admin password comes from `SEED_SUPERADMIN_PASSWORD` in `apps/api/.env`. Change it, and `JWT_ACCESS_SECRET`, for any real deployment. `npm run seed -- --no-demo` skips the demo lab (this is required in production).

## Scripts

| Command             | What it does                                                     |
| ------------------- | ---------------------------------------------------------------- |
| `npm run dev`       | API (watch mode) and web dev server                              |
| `npm test`          | Unit and API tests (uses an in-memory MongoDB, no Docker needed) |
| `npm run typecheck` | TypeScript across all packages                                   |
| `npm run lint`      | ESLint                                                           |
| `npm run build`     | Production builds (`apps/api/dist`, `apps/web/dist`)             |
| `npm run seed`      | Load reference data and demo accounts (safe to re-run)           |

## Key rules for contributors

- **Tenancy:** every lab-scoped model uses `tenantPlugin` and declares `labId: tenantField`. Queries are scoped to the logged-in user's lab automatically. Code outside a request (seeds, jobs) must use `runAsLab(labId, fn)`. Crossing labs needs `runAsSystem(fn)` with explicit `labId` filters.
- **Audit:** call `audit({...})` for every create, update or status change on patient, request, sample, result or invoice data.
- **Validation:** request bodies are validated with Zod schemas from `@lab/shared`, so the web forms use the same rules.
