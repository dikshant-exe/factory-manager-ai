CREATE TYPE "SimulationSnapshotType" AS ENUM ('FINANCIAL', 'INVENTORY');
CREATE TYPE "SimulationScenarioType" AS ENUM ('SALES', 'SUPPLIER_COST', 'OPERATING_EXPENSE', 'INVENTORY', 'COMBINED');

CREATE TABLE "SimulationScenario" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "createdByUserId" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "description" VARCHAR(500),
  "type" "SimulationScenarioType" NOT NULL DEFAULT 'COMBINED',
  "configuration" JSONB NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "isArchived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SimulationScenario_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SimulationScenario_version_check" CHECK ("version" > 0)
);
CREATE UNIQUE INDEX "SimulationScenario_id_organizationId_key" ON "SimulationScenario"("id", "organizationId");
CREATE INDEX "SimulationScenario_organizationId_isArchived_updatedAt_idx" ON "SimulationScenario"("organizationId", "isArchived", "updatedAt");
ALTER TABLE "SimulationScenario" ADD CONSTRAINT "SimulationScenario_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SimulationScenario" ADD CONSTRAINT "SimulationScenario_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "SimulationRun" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "scenarioId" UUID NOT NULL,
  "scenarioName" VARCHAR(120) NOT NULL,
  "scenarioVersion" INTEGER NOT NULL,
  "requestKey" UUID NOT NULL,
  "executedByUserId" UUID NOT NULL,
  "baselineStart" TIMESTAMP(3) NOT NULL,
  "baselineEnd" TIMESTAMP(3) NOT NULL,
  "baselineDays" INTEGER NOT NULL,
  "methodVersion" VARCHAR(40) NOT NULL,
  "configuration" JSONB NOT NULL,
  "dataQuality" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SimulationRun_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SimulationRun_scenario_version_check" CHECK ("scenarioVersion" > 0),
  CONSTRAINT "SimulationRun_baseline_days_check" CHECK ("baselineDays" BETWEEN 28 AND 365),
  CONSTRAINT "SimulationRun_window_order_check" CHECK ("baselineEnd" > "baselineStart")
);
CREATE UNIQUE INDEX "SimulationRun_id_organizationId_key" ON "SimulationRun"("id", "organizationId");
CREATE UNIQUE INDEX "SimulationRun_organizationId_requestKey_scenarioId_key" ON "SimulationRun"("organizationId", "requestKey", "scenarioId");
CREATE INDEX "SimulationRun_organizationId_scenarioId_createdAt_idx" ON "SimulationRun"("organizationId", "scenarioId", "createdAt");
CREATE INDEX "SimulationRun_organizationId_createdAt_idx" ON "SimulationRun"("organizationId", "createdAt");
ALTER TABLE "SimulationRun" ADD CONSTRAINT "SimulationRun_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SimulationRun" ADD CONSTRAINT "SimulationRun_scenarioId_organizationId_fkey" FOREIGN KEY ("scenarioId", "organizationId") REFERENCES "SimulationScenario"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SimulationRun" ADD CONSTRAINT "SimulationRun_executedByUserId_fkey" FOREIGN KEY ("executedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "SimulationSnapshot" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "runId" UUID NOT NULL,
  "type" "SimulationSnapshotType" NOT NULL,
  "dimensionKey" VARCHAR(100) NOT NULL,
  "currency" CHAR(3),
  "result" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SimulationSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SimulationSnapshot_id_organizationId_key" ON "SimulationSnapshot"("id", "organizationId");
CREATE UNIQUE INDEX "SimulationSnapshot_organizationId_runId_type_dimensionKey_key" ON "SimulationSnapshot"("organizationId", "runId", "type", "dimensionKey");
CREATE INDEX "SimulationSnapshot_organizationId_runId_idx" ON "SimulationSnapshot"("organizationId", "runId");
ALTER TABLE "SimulationSnapshot" ADD CONSTRAINT "SimulationSnapshot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SimulationSnapshot" ADD CONSTRAINT "SimulationSnapshot_runId_organizationId_fkey" FOREIGN KEY ("runId", "organizationId") REFERENCES "SimulationRun"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SimulationEvidence" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "snapshotId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SimulationEvidence_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SimulationEvidence_organizationId_snapshotId_eventId_key" ON "SimulationEvidence"("organizationId", "snapshotId", "eventId");
CREATE INDEX "SimulationEvidence_organizationId_eventId_idx" ON "SimulationEvidence"("organizationId", "eventId");
ALTER TABLE "SimulationEvidence" ADD CONSTRAINT "SimulationEvidence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SimulationEvidence" ADD CONSTRAINT "SimulationEvidence_snapshotId_organizationId_fkey" FOREIGN KEY ("snapshotId", "organizationId") REFERENCES "SimulationSnapshot"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SimulationEvidence" ADD CONSTRAINT "SimulationEvidence_eventId_organizationId_fkey" FOREIGN KEY ("eventId", "organizationId") REFERENCES "BusinessEvent"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SimulationScenario" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SimulationScenario" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation ON "SimulationScenario"
  USING ("organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')::uuid)
  WITH CHECK ("organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);

DO $$ DECLARE tenant_table TEXT; BEGIN
  FOREACH tenant_table IN ARRAY ARRAY['SimulationRun', 'SimulationSnapshot', 'SimulationEvidence'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('CREATE POLICY organization_isolation ON %I USING ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid) WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid)', tenant_table);
  END LOOP;
END $$;

CREATE FUNCTION reject_simulation_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Simulation runs, snapshots, and evidence are immutable';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "SimulationRun_immutable" BEFORE UPDATE OR DELETE ON "SimulationRun" FOR EACH ROW EXECUTE FUNCTION reject_simulation_history_mutation();
CREATE TRIGGER "SimulationSnapshot_immutable" BEFORE UPDATE OR DELETE ON "SimulationSnapshot" FOR EACH ROW EXECUTE FUNCTION reject_simulation_history_mutation();
CREATE TRIGGER "SimulationEvidence_immutable" BEFORE UPDATE OR DELETE ON "SimulationEvidence" FOR EACH ROW EXECUTE FUNCTION reject_simulation_history_mutation();

CREATE FUNCTION reject_scenario_delete_with_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() <= 1 AND EXISTS (SELECT 1 FROM "SimulationRun" WHERE "scenarioId" = OLD."id" AND "organizationId" = OLD."organizationId") THEN
    RAISE EXCEPTION 'A scenario with simulation history cannot be deleted';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "SimulationScenario_preserve_history" BEFORE DELETE ON "SimulationScenario" FOR EACH ROW EXECUTE FUNCTION reject_scenario_delete_with_history();
