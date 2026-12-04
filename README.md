# factory-manager-ai
AI-powered factory management and business intelligence platform.

## Database setup

The database uses PostgreSQL with Prisma ORM 7. Copy `.env.example` to `.env` and replace the placeholders with real connection strings. `DATABASE_URL` is for the application runtime and must use a restricted role. `MIGRATION_DATABASE_URL` is for Prisma CLI schema operations and must use a separate migration role with the required DDL privileges. Keep `.env` private; it is ignored by Git.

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

Tenant data is modeled with an `organizationId`. The initial migration enables and forces PostgreSQL row-level security for tenant-owned tables. Tenant queries must run through `withOrganizationScope(organizationId, userId, callback)`, which sets transaction-local scope and checks membership before running application queries. Composite foreign keys also prevent records from referring to products, customers, warehouses, sales, or suppliers in another organization. Authentication is not included yet; callers must pass a user ID established by a future authenticated server request, never an untrusted client value.

The runtime database role must not be a PostgreSQL superuser, have `BYPASSRLS`, or own the tables. Grant it only the schema usage and row-level `SELECT`, `INSERT`, `UPDATE`, and `DELETE` permissions required by the application; do not grant `TRUNCATE`, DDL, or policy-management rights. PostgreSQL table owners can alter policies and `TRUNCATE` is not filtered by RLS, so keep the migration role out of the application runtime. `FORCE ROW LEVEL SECURITY` subjects ordinary table-owner queries to policies, but does not constrain superusers or `BYPASSRLS` roles. Organization provisioning will need a separately authorized setup path when authentication is implemented.
