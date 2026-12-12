# FORGEX AI — Factory Intelligence Platform

**An organization-scoped factory operations and business-intelligence platform.**

FORGEX AI is being built to help manufacturing teams manage day-to-day operations and turn recorded business events into explainable operational insights. The project emphasizes evidence-backed analysis, tenant isolation, auditable workflows, and deterministic calculations instead of inventing business data or taking unreviewed actions.

## Product capabilities implemented in the repository

- **Factory operations:** products, customers, suppliers, warehouses, inventory movements, sales, purchases, and expenses.
- **Perception Engine:** records business events and derives operational observations.
- **Intelligence Engine:** analyzes expense, purchasing, supplier, sales, and inventory patterns with evidence-linked findings.
- **Prediction Engine:** produces time-horizon forecasts and warehouse-level shortage signals from recorded history.
- **Simulation Engine:** compares repeatable scenarios against a captured operational baseline.
- **Decision & Execution Engine:** creates reviewable decisions and internal operational tasks rather than silently changing business records.
- **Authentication and organizations:** credential-based authentication, organization membership, role checks, and tenant-scoped data access.

## Current implementation status

This repository contains substantial application and domain logic, but it is **not yet a ready-to-use hosted product**. The PostgreSQL migrations are prepared but have **not been applied**. Registration, login, and protected workspace data will not function until a real PostgreSQL database is configured, the separate runtime and migration roles are created, and the migrations are applied successfully.

The README below documents the required setup and the security boundaries that must be preserved. Do not deploy with placeholder environment values or a database role that bypasses row-level security.

## Technology

- Next.js and TypeScript
- Tailwind CSS and shadcn/ui
- PostgreSQL and Prisma ORM
- Auth.js Credentials provider and Argon2id
- Zod validation
- PostgreSQL row-level security and organization-scoped authorization

**Repository:** [dikshant-exe/factory-manager-ai](https://github.com/dikshant-exe/factory-manager-ai)

---

## Database setup

The database uses PostgreSQL with Prisma ORM 7. Copy `.env.example` to `.env` and replace the placeholders with real connection strings and a random `AUTH_SECRET` of at least 32 bytes. `DATABASE_URL` is for the application runtime and must use a restricted role. `MIGRATION_DATABASE_URL` is for Prisma CLI schema operations and must use a separate migration role with the required DDL privileges. Keep `.env` private; it is ignored by Git.

Generate Prisma Client and validate the schema:

```bash
npm install
npm run db:generate
npm run db:validate
```

The initial, factory operations, Perception Engine, Intelligence Engine, Prediction Engine, Simulation Engine, and Decision & Execution Engine migration SQL are prepared but have not been applied. Once both real connection URLs and the PostgreSQL roles described below are configured, apply all pending migrations with:

```bash
npx prisma migrate dev --config prisma7.config.ts
```

Tenant data is modeled with an `organizationId`. The initial migration enables and forces PostgreSQL row-level security for tenant-owned tables. Organization operations run through `withOrganizationAuthorization`, which derives user and organization IDs from the server-verified Auth.js session, checks the current membership and role, then invokes `withOrganizationScope` to set transaction-local RLS scope. Never accept a user ID or organization ID from browser input. Composite foreign keys also prevent records from referring to products, customers, warehouses, sales, or suppliers in another organization.

The runtime database role must not be a PostgreSQL superuser, have `BYPASSRLS`, or own the tables. Grant it only the schema usage and row-level `SELECT`, `INSERT`, `UPDATE`, and `DELETE` permissions required by the application, including `Purchase`, `PurchaseItem`, `BusinessEvent`, `BusinessInvestigation`, `BusinessInvestigationEvent`, `BusinessObservation`, `BusinessFinding`, `BusinessEventEvidence`, `IntelligenceFindingActivity`, `ForecastRun`, `ForecastSnapshot`, `ForecastEvidence`, `SimulationScenario`, `SimulationRun`, `SimulationSnapshot`, `SimulationEvidence`, `Decision`, `DecisionEvidence`, `DecisionActivity`, `DecisionApproval`, `Execution`, `ExecutionActivity`, `ExecutionEvidence`, and `OperationalTask`; do not grant `TRUNCATE`, DDL, or policy-management rights. PostgreSQL table owners can alter policies and `TRUNCATE` is not filtered by RLS, so keep the migration role out of the application runtime. `FORCE ROW LEVEL SECURITY` subjects ordinary table-owner queries to policies, but does not constrain superusers or `BYPASSRLS` roles.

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

## Simulation Engine

The Simulation Centre saves versioned what-if scenarios and immutable runs. Owner/Admin users can run up to ten saved scenarios against the same captured 180-day baseline. Supported assumptions adjust sales volume and selling price, received supplier purchase costs, and an operating expense category by percentage and/or recurring monthly amount. Currency totals remain separated. Hypothetical 30-day finished-good inventory pressure uses average sales over eight completed weeks by product and warehouse, compared with current stock reconstructed from the complete movement ledger, including both sides of transfers. Each run stores source-window metadata, scenario configuration/version, currency and inventory comparisons, and up to 100 evidence event links per result.

The recorded balance is revenue less received purchase costs and operating expenses; it is not profit, margin, or cash at bank. Purchase expenses can be counted twice if separately recorded. The baseline uses only records with matching immutable business events and is capped at 5,000 rows per source query; reached limits and missing event links are recorded. Inventory pressure requires at least four active weeks of the prior eight, excludes sales without a warehouse and archived products, and does not model raw-material consumption. Production capacity, bills of materials, labor, machine utilization, taxes, receivables, and automatic operational actions are unsupported. Fixed monthly expense assumptions are applied over the six-month baseline in the organization default currency, and expense totals cannot fall below zero. Simulation writes only scenario/run/snapshot/evidence records; it does not alter operational business data. The Simulation Engine migration is prepared but unapplied. RLS policies, row-level grants, and concurrent idempotent run behavior require verification with a configured PostgreSQL database.

## Decision and Execution Engine

The Decision Centre deterministically proposes evidence-linked recommendations from current open intelligence findings, shortage warnings in the latest saved forecast, and saved hypothetical simulations. Simulation-derived entries are scenario reviews, not actual savings or predictions. Findings are deduplicated by stable identity. Each proposal shows evidence, estimated or unquantified impact, quality notes, risks, benefits, and a review deadline.

Owner/Admin users open proposals for review, approve or reject them (rejection requires a reason), then explicitly invoke execution. When an organization has more than one member, a proposal creator cannot approve their own decision. Approvals expire after at most 72 hours. Decision parameters and action type are fingerprinted and revalidated before approval and execution. The bounded action registry creates internal inventory, supplier, expense, sales, or scenario review tasks only. It does not alter stock or financial records, create purchase orders, contact suppliers, or send payments. Task creation and lifecycle/audit records share one organization-scoped transaction; duplicate execution requests return the original result. The Decision Engine migration is prepared but unapplied. RLS, approval concurrency, execution idempotency, and history triggers require verification against PostgreSQL.

## Authentication

Authentication uses the Auth.js Credentials provider with encrypted JWT sessions in secure, HTTP-only cookies (8-hour lifetime). Passwords are hashed with Argon2id. Registration creates the user, organization, and `OWNER` membership atomically under the existing transaction-local RLS settings; this narrowly scoped bootstrap path does not disable or bypass RLS. User rows are normally visible only to that user; login can read only the account matching the normalized email through a dedicated RLS policy. Session organization IDs come from the authenticated server session, and organization access rechecks membership through `withOrganizationScope`.

Set `AUTH_SECRET` before running the app. Authentication screens and code can be built without PostgreSQL, but registration, login, and protected workspace data are not functional until the schema migration is applied and both database roles are configured. No migration has been run. A small in-process limiter reduces repeated attempts by email and, when configured, by IP; it is not shared across server instances. Set `AUTH_CLIENT_IP_HEADER` only to a header that a trusted proxy overwrites with a single validated client IP. Configure a shared edge rate limit before public deployment; otherwise registration can still be abused using many email addresses. Email verification and password reset are not included.
