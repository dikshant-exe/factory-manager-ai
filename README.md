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

The initial, factory operations, Perception Engine, Intelligence Engine, and Prediction Engine migration SQL are prepared but have not been applied. Once both real connection URLs and the PostgreSQL roles described below are configured, apply all pending migrations with:

```bash
npx prisma migrate dev --config prisma7.config.ts
```

Tenant data is modeled with an `organizationId`. The initial migration enables and forces PostgreSQL row-level security for tenant-owned tables. Organization operations run through `withOrganizationAuthorization`, which derives user and organization IDs from the server-verified Auth.js session, checks the current membership and role, then invokes `withOrganizationScope` to set transaction-local RLS scope. Never accept a user ID or organization ID from browser input. Composite foreign keys also prevent records from referring to products, customers, warehouses, sales, or suppliers in another organization.

The runtime database role must not be a PostgreSQL superuser, have `BYPASSRLS`, or own the tables. Grant it only the schema usage and row-level `SELECT`, `INSERT`, `UPDATE`, and `DELETE` permissions required by the application, including `Purchase`, `PurchaseItem`, `BusinessEvent`, `BusinessInvestigation`, `BusinessInvestigationEvent`, `BusinessObservation`, `BusinessFinding`, `BusinessEventEvidence`, `IntelligenceFindingActivity`, `ForecastRun`, `ForecastSnapshot`, and `ForecastEvidence`; do not grant `TRUNCATE`, DDL, or policy-management rights. PostgreSQL table owners can alter policies and `TRUNCATE` is not filtered by RLS, so keep the migration role out of the application runtime. `FORCE ROW LEVEL SECURITY` subjects ordinary table-owner queries to policies, but does not constrain superusers or `BYPASSRLS` roles.

## Factory operations

Products, customers, suppliers, warehouses, inventory movements, sales, purchases, and expenses are organization-scoped. Product, warehouse, partner, sale, purchase, and expense records are archived or status-transitioned rather than physically removed. Current stock is calculated from the inventory movement ledger; sale confirmation, purchase receipt, and stock changes use database transactions and lock product rows before checking available quantities. All operational server actions derive tenant and user IDs from the authenticated server session. No sample financial data is used by the operations dashboard.

Purchases are tracked separately from expenses. Confirmed sales calculate prices from the current product catalog and do not support tax configuration in this milestone. The new operations migration adds purchase records, reorder thresholds, contact archiving, sale discounts/idempotency, and audit links from ledger rows. It relaxes the initial positive-quantity check only for non-zero signed adjustment movements. The migration remains unapplied until a real PostgreSQL environment is configured.

## Perception Engine

Business operations append validated, organization-owned events in the same Prisma transaction as their source writes. Event source fields are protected by a PostgreSQL immutability trigger; only processing metadata can change. Event payloads contain business identifiers and selected values, not free-form notes or authentication data. Source entity references are polymorphic, so they are resolved with an organization predicate in the Perception data service; event/evidence/observation/finding/investigation links use tenant-composite foreign keys.

The Perception Engine screen shows events from the point tracking was introduced; older operational records are not backfilled or represented as observed history. The PostgreSQL-backed processor claims a bounded batch using FOR UPDATE SKIP LOCKED, a claim token, and a two-minute lease. It retries failures with bounded exponential backoff and supports an explicit administrator replay for dead-lettered events. The deterministic processor derives reorder-threshold observations and invokes intelligence analyzers for relevant expense, purchase, sale and stock events. Owner/Admin users can also run an organization-scoped manual analysis. Findings use stable idempotency keys and append-only lifecycle activity records.

The perception and intelligence migrations apply RLS with FORCE ROW LEVEL SECURITY to new organization-owned tables. As with the existing schema, the runtime role must be a restricted non-owner without BYPASSRLS, and the migration role must remain separate. The migrations are forward-only and have not been executed; event atomicity, RLS behavior, concurrent claim locking, finding upsert concurrency and lifecycle mutations still require verification against a configured PostgreSQL database.

## Intelligence Engine

The Intelligence Centre runs deterministic expense, purchase-price, supplier, sales, inventory and cross-domain trend rules against up to 180 days of organization-scoped records that have matching immutable business events. Each scan is bounded to 1,000 expenses, 2,000 purchase lines, 1,000 sales, 2,000 stock movements and 5,000 source events; the newest records are retained, and any reached limit is reported to the user. Findings are only persisted when every cited event exists in the active organization. Centralized, code-configurable thresholds live in `src/features/intelligence/thresholds.ts`. Rules use minimum sample counts, prior periods and explicit percentage thresholds; insufficient history produces no anomaly finding and is surfaced after a manual scan.

Purchase price variance estimates compare received quantity at a prior unit price; expense category increases compare adjacent recorded periods. They are labeled estimated, are not complete profit calculations and can overlap across active periods. Sales trend gaps are revenue comparisons, not profit. Complete COGS, production costs, bills of materials, seasonal adjustment, scheduled analysis, AI-generated explanations and automatic business actions are not included. Findings retain supporting calculation values, evidence links, first/last detection timestamps, severity, impact classification, acknowledgement, resolution and append-only lifecycle history. Manual analysis and investigations require an Owner or Admin; organization members can acknowledge and resolve findings.

## Prediction Engine

The Forecasting Centre generates immutable, organization-scoped forecast runs for 7-, 30-, or 90-day horizons. It fits an ordinary least-squares linear trend to 26 completed weekly buckets, requires at least 12 periods and 4 active weeks, and produces widening mean-absolute-error bands. Confidence combines active-week coverage and in-sample fit; it is a data-quality score, not a calibrated probability. Every snapshot records its method version, sample size, forecast range, warnings, and up to 100 linked business events. Generation is limited to Owner/Admin and never triggers purchases, stock changes, or financial actions.

Sales and product demand use confirmed/fulfilled sales with matching events. Demand and shortage forecasts cover up to 12 sold finished goods, prioritizing those with the most linked sales lines; the centre reports when that cap excludes additional products. Shortage forecasts compare sales demand and current ledger stock at the same warehouse, account for both sides of transfers, and exclude unassigned sales and archived products. Current stock uses the complete organization-scoped movement ledger as of generation time. Purchase cost forecasts use received purchase lines. The cash-flow view is a recorded-transaction proxy (sales less expenses and received purchase totals), not cash at bank, and can miss payment timing, receivables, payables, taxes, and other flows. If a purchase is also recorded as an expense, its outflow may be counted twice. Forecast history loads up to 5,000 sales, sale lines, expense, purchase, purchase-line, and inventory-ledger rows plus 5,000 source events; coverage metadata reports reached limits and records without matching events. Current stock still uses the complete movement ledger aggregation. Historical data is not backfilled. Forecast snapshots and evidence have forced RLS and are append-only. The Prediction Engine migration is prepared but unapplied; PostgreSQL RLS, ledger aggregation, snapshot inserts, and evidence foreign keys require verification against a configured database.

## Authentication

Authentication uses the Auth.js Credentials provider with encrypted JWT sessions in secure, HTTP-only cookies (8-hour lifetime). Passwords are hashed with Argon2id. Registration creates the user, organization, and `OWNER` membership atomically under the existing transaction-local RLS settings; this narrowly scoped bootstrap path does not disable or bypass RLS. User rows are normally visible only to that user; login can read only the account matching the normalized email through a dedicated RLS policy. Session organization IDs come from the authenticated server session, and organization access rechecks membership through `withOrganizationScope`.

Set `AUTH_SECRET` before running the app. Authentication screens and code can be built without PostgreSQL, but registration, login, and protected workspace data are not functional until the schema migration is applied and both database roles are configured. No migration has been run. A small in-process limiter reduces repeated attempts by email and, when configured, by IP; it is not shared across server instances. Set `AUTH_CLIENT_IP_HEADER` only to a header that a trusted proxy overwrites with a single validated client IP. Configure a shared edge rate limit before public deployment; otherwise registration can still be abused using many email addresses. Email verification and password reset are not included.
