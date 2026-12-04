# factory-manager-ai
AI-powered factory management and business intelligence platform.

## Database setup

The database uses PostgreSQL with Prisma ORM 7. Copy `.env.example` to `.env` and replace the placeholders with real connection strings and a random `AUTH_SECRET` of at least 32 bytes. `DATABASE_URL` is for the application runtime and must use a restricted role. `MIGRATION_DATABASE_URL` is for Prisma CLI schema operations and must use a separate migration role with the required DDL privileges. Keep `.env` private; it is ignored by Git.

Generate Prisma Client and validate the schema:

```bash
npm install
npm run db:generate
npm run db:validate
```

The initial migration SQL is prepared but has not been applied. Once both real connection URLs are configured, apply it with:

```bash
npx prisma migrate dev --config prisma7.config.ts
```

Tenant data is modeled with an `organizationId`. The initial migration enables and forces PostgreSQL row-level security for tenant-owned tables. Organization operations run through `withOrganizationAuthorization`, which derives user and organization IDs from the server-verified Auth.js session, checks the current membership and role, then invokes `withOrganizationScope` to set transaction-local RLS scope. Never accept a user ID or organization ID from browser input. Composite foreign keys also prevent records from referring to products, customers, warehouses, sales, or suppliers in another organization.

The runtime database role must not be a PostgreSQL superuser, have `BYPASSRLS`, or own the tables. Grant it only the schema usage and row-level `SELECT`, `INSERT`, `UPDATE`, and `DELETE` permissions required by the application; do not grant `TRUNCATE`, DDL, or policy-management rights. PostgreSQL table owners can alter policies and `TRUNCATE` is not filtered by RLS, so keep the migration role out of the application runtime. `FORCE ROW LEVEL SECURITY` subjects ordinary table-owner queries to policies, but does not constrain superusers or `BYPASSRLS` roles.

## Authentication

Authentication uses the Auth.js Credentials provider with encrypted JWT sessions in secure, HTTP-only cookies (8-hour lifetime). Passwords are hashed with Argon2id. Registration creates the user, organization, and `OWNER` membership atomically under the existing transaction-local RLS settings; this narrowly scoped bootstrap path does not disable or bypass RLS. User rows are normally visible only to that user; login can read only the account matching the normalized email through a dedicated RLS policy. Session organization IDs come from the authenticated server session, and organization access rechecks membership through `withOrganizationScope`.

Set `AUTH_SECRET` before running the app. Authentication screens and code can be built without PostgreSQL, but registration, login, and protected workspace data are not functional until the schema migration is applied and both database roles are configured. No migration has been run. A small in-process limiter reduces repeated attempts by email and, when configured, by IP; it is not shared across server instances. Set `AUTH_CLIENT_IP_HEADER` only to a header that a trusted proxy overwrites with a single validated client IP. Configure a shared edge rate limit before public deployment; otherwise registration can still be abused using many email addresses. Email verification and password reset are not included.
