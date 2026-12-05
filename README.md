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

The initial, factory operations, and Perception Engine migration SQL are prepared but have not been applied. Once both real connection URLs and the PostgreSQL roles described below are configured, apply all pending migrations with:

```bash
npx prisma migrate dev --config prisma7.config.ts
```

Tenant data is modeled with an `organizationId`. The initial migration enables and forces PostgreSQL row-level security for tenant-owned tables. Organization operations run through `withOrganizationAuthorization`, which derives user and organization IDs from the server-verified Auth.js session, checks the current membership and role, then invokes `withOrganizationScope` to set transaction-local RLS scope. Never accept a user ID or organization ID from browser input. Composite foreign keys also prevent records from referring to products, customers, warehouses, sales, or suppliers in another organization.

The runtime database role must not be a PostgreSQL superuser, have `BYPASSRLS`, or own the tables. Grant it only the schema usage and row-level `SELECT`, `INSERT`, `UPDATE`, and `DELETE` permissions required by the application, including `Purchase`, `PurchaseItem`, `BusinessEvent`, `BusinessInvestigation`, `BusinessInvestigationEvent`, `BusinessObservation`, `BusinessFinding`, and `BusinessEventEvidence`; do not grant `TRUNCATE`, DDL, or policy-management rights. PostgreSQL table owners can alter policies and `TRUNCATE` is not filtered by RLS, so keep the migration role out of the application runtime. `FORCE ROW LEVEL SECURITY` subjects ordinary table-owner queries to policies, but does not constrain superusers or `BYPASSRLS` roles.

## Factory operations

Products, customers, suppliers, warehouses, inventory movements, sales, purchases, and expenses are organization-scoped. Product, warehouse, partner, sale, purchase, and expense records are archived or status-transitioned rather than physically removed. Current stock is calculated from the inventory movement ledger; sale confirmation, purchase receipt, and stock changes use database transactions and lock product rows before checking available quantities. All operational server actions derive tenant and user IDs from the authenticated server session. No sample financial data is used by the operations dashboard.

Purchases are tracked separately from expenses. Confirmed sales calculate prices from the current product catalog and do not support tax configuration in this milestone. The new operations migration adds purchase records, reorder thresholds, contact archiving, sale discounts/idempotency, and audit links from ledger rows. It relaxes the initial positive-quantity check only for non-zero signed adjustment movements. The migration remains unapplied until a real PostgreSQL environment is configured.

## Perception Engine

Business operations append validated, organization-owned events in the same Prisma transaction as their source writes. Event source fields are protected by a PostgreSQL immutability trigger; only processing metadata can change. Event payloads contain business identifiers and selected values, not free-form notes or authentication data. Source entity references are polymorphic, so they are resolved with an organization predicate in the Perception data service; event/evidence/observation/finding/investigation links use tenant-composite foreign keys.

The Perception Engine screen shows events from the point tracking was introduced; older operational records are not backfilled or represented as observed history. The PostgreSQL-backed processor claims a bounded batch using FOR UPDATE SKIP LOCKED, a claim token, and a two-minute lease. It retries failures with bounded exponential backoff and supports an explicit administrator replay for dead-lettered events. The current deterministic processor derives only reorder-threshold observations and their source links. Other events are recorded and safely acknowledged; no LLM, anomaly detector, prediction, or autonomous action is implemented.

The perception migration applies RLS with FORCE ROW LEVEL SECURITY to all new organization-owned tables. As with the existing schema, the runtime role must be a restricted non-owner without BYPASSRLS, and the migration role must remain separate. The migration is forward-only and has not been executed; event atomicity, RLS behavior, and concurrent claim locking still require verification against a configured PostgreSQL database.

## Authentication

Authentication uses the Auth.js Credentials provider with encrypted JWT sessions in secure, HTTP-only cookies (8-hour lifetime). Passwords are hashed with Argon2id. Registration creates the user, organization, and `OWNER` membership atomically under the existing transaction-local RLS settings; this narrowly scoped bootstrap path does not disable or bypass RLS. User rows are normally visible only to that user; login can read only the account matching the normalized email through a dedicated RLS policy. Session organization IDs come from the authenticated server session, and organization access rechecks membership through `withOrganizationScope`.

Set `AUTH_SECRET` before running the app. Authentication screens and code can be built without PostgreSQL, but registration, login, and protected workspace data are not functional until the schema migration is applied and both database roles are configured. No migration has been run. A small in-process limiter reduces repeated attempts by email and, when configured, by IP; it is not shared across server instances. Set `AUTH_CLIENT_IP_HEADER` only to a header that a trusted proxy overwrites with a single validated client IP. Configure a shared edge rate limit before public deployment; otherwise registration can still be abused using many email addresses. Email verification and password reset are not included.
