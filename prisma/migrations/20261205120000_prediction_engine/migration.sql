CREATE TYPE "ForecastType" AS ENUM ('DEMAND', 'INVENTORY_SHORTAGE', 'CASH_FLOW', 'SALES_TREND', 'PURCHASE_COST');

CREATE TABLE "ForecastRun" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "generatedByUserId" UUID,
  "windowDays" INTEGER NOT NULL,
  "windowStart" TIMESTAMP(3) NOT NULL,
  "windowEnd" TIMESTAMP(3) NOT NULL,
  "horizonDays" INTEGER NOT NULL,
  "methodVersion" VARCHAR(40) NOT NULL,
  "dataQuality" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ForecastRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ForecastRun_window_days_check" CHECK ("windowDays" BETWEEN 28 AND 365),
  CONSTRAINT "ForecastRun_horizon_days_check" CHECK ("horizonDays" IN (7, 30, 90)),
  CONSTRAINT "ForecastRun_window_order_check" CHECK ("windowEnd" > "windowStart")
);
CREATE UNIQUE INDEX "ForecastRun_id_organizationId_key" ON "ForecastRun"("id", "organizationId");
CREATE INDEX "ForecastRun_organizationId_createdAt_idx" ON "ForecastRun"("organizationId", "createdAt");
CREATE INDEX "ForecastRun_organizationId_horizonDays_createdAt_idx" ON "ForecastRun"("organizationId", "horizonDays", "createdAt");
ALTER TABLE "ForecastRun" ADD CONSTRAINT "ForecastRun_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ForecastRun" ADD CONSTRAINT "ForecastRun_generatedByUserId_fkey" FOREIGN KEY ("generatedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ForecastSnapshot" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "runId" UUID NOT NULL,
  "kind" "ForecastType" NOT NULL,
  "dimensionKey" VARCHAR(100) NOT NULL,
  "label" VARCHAR(180) NOT NULL,
  "unit" VARCHAR(24) NOT NULL,
  "currency" CHAR(3),
  "sampleSize" INTEGER NOT NULL,
  "confidence" DECIMAL(5,4) NOT NULL,
  "method" VARCHAR(80) NOT NULL,
  "forecast" JSONB NOT NULL,
  "predictedTotal" DECIMAL(19,4),
  "lowerBound" DECIMAL(19,4),
  "upperBound" DECIMAL(19,4),
  "warning" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ForecastSnapshot_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ForecastSnapshot_sample_size_check" CHECK ("sampleSize" >= 0),
  CONSTRAINT "ForecastSnapshot_confidence_check" CHECK ("confidence" BETWEEN 0 AND 1),
  CONSTRAINT "ForecastSnapshot_bounds_check" CHECK (("lowerBound" IS NULL AND "upperBound" IS NULL) OR ("upperBound" >= "lowerBound"))
);
CREATE UNIQUE INDEX "ForecastSnapshot_id_organizationId_key" ON "ForecastSnapshot"("id", "organizationId");
CREATE UNIQUE INDEX "ForecastSnapshot_organizationId_runId_kind_dimensionKey_key" ON "ForecastSnapshot"("organizationId", "runId", "kind", "dimensionKey");
CREATE INDEX "ForecastSnapshot_organizationId_kind_createdAt_idx" ON "ForecastSnapshot"("organizationId", "kind", "createdAt");
CREATE INDEX "ForecastSnapshot_organizationId_runId_idx" ON "ForecastSnapshot"("organizationId", "runId");
ALTER TABLE "ForecastSnapshot" ADD CONSTRAINT "ForecastSnapshot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ForecastSnapshot" ADD CONSTRAINT "ForecastSnapshot_runId_organizationId_fkey" FOREIGN KEY ("runId", "organizationId") REFERENCES "ForecastRun"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "ForecastEvidence" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "snapshotId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ForecastEvidence_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ForecastEvidence_organizationId_snapshotId_eventId_key" ON "ForecastEvidence"("organizationId", "snapshotId", "eventId");
CREATE INDEX "ForecastEvidence_organizationId_eventId_idx" ON "ForecastEvidence"("organizationId", "eventId");
ALTER TABLE "ForecastEvidence" ADD CONSTRAINT "ForecastEvidence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ForecastEvidence" ADD CONSTRAINT "ForecastEvidence_snapshotId_organizationId_fkey" FOREIGN KEY ("snapshotId", "organizationId") REFERENCES "ForecastSnapshot"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ForecastEvidence" ADD CONSTRAINT "ForecastEvidence_eventId_organizationId_fkey" FOREIGN KEY ("eventId", "organizationId") REFERENCES "BusinessEvent"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

DO $$ DECLARE tenant_table TEXT; BEGIN
  FOREACH tenant_table IN ARRAY ARRAY['ForecastRun', 'ForecastSnapshot', 'ForecastEvidence'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('CREATE POLICY organization_isolation ON %I USING ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid) WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid)', tenant_table);
  END LOOP;
END $$;

CREATE FUNCTION reject_forecast_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Forecast runs and snapshots are immutable';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "ForecastRun_immutable" BEFORE UPDATE OR DELETE ON "ForecastRun" FOR EACH ROW EXECUTE FUNCTION reject_forecast_mutation();
CREATE TRIGGER "ForecastSnapshot_immutable" BEFORE UPDATE OR DELETE ON "ForecastSnapshot" FOR EACH ROW EXECUTE FUNCTION reject_forecast_mutation();
CREATE TRIGGER "ForecastEvidence_immutable" BEFORE UPDATE OR DELETE ON "ForecastEvidence" FOR EACH ROW EXECUTE FUNCTION reject_forecast_mutation();
