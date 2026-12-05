CREATE TYPE "BusinessEventCategory" AS ENUM ('PRODUCT', 'INVENTORY', 'SALES', 'PURCHASING', 'FINANCE', 'RELATIONSHIPS');
CREATE TYPE "BusinessEventType" AS ENUM ('PRODUCT_CREATED', 'PRODUCT_UPDATED', 'PRODUCT_ARCHIVED', 'STOCK_RECEIVED', 'STOCK_REDUCED', 'STOCK_ADJUSTED', 'STOCK_TRANSFERRED', 'INVENTORY_REORDER_THRESHOLD_REACHED', 'SALE_CREATED', 'SALE_CONFIRMED', 'PURCHASE_CREATED', 'PURCHASE_RECEIVED', 'EXPENSE_RECORDED', 'CUSTOMER_CREATED', 'CUSTOMER_UPDATED', 'CUSTOMER_ARCHIVED', 'SUPPLIER_CREATED', 'SUPPLIER_UPDATED', 'SUPPLIER_ARCHIVED', 'WAREHOUSE_CREATED', 'WAREHOUSE_ARCHIVED');
CREATE TYPE "BusinessEventProcessingStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED');
CREATE TYPE "BusinessObservationImportance" AS ENUM ('INFO', 'WARNING', 'HIGH');
CREATE TYPE "IntelligenceRecordStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED');

CREATE TABLE "BusinessEvent" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "eventType" "BusinessEventType" NOT NULL,
  "category" "BusinessEventCategory" NOT NULL,
  "sourceEntityType" VARCHAR(80) NOT NULL,
  "sourceEntityId" UUID NOT NULL,
  "payload" JSONB NOT NULL,
  "actorUserId" UUID,
  "correlationId" VARCHAR(100),
  "idempotencyKey" VARCHAR(160),
  "processingStatus" "BusinessEventProcessingStatus" NOT NULL DEFAULT 'PENDING',
  "processingAttempts" INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimedAt" TIMESTAMP(3),
  "claimToken" UUID,
  "processedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BusinessEvent_attempts_nonnegative" CHECK ("processingAttempts" >= 0)
);
CREATE TABLE "BusinessInvestigation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "description" TEXT,
  "status" "IntelligenceRecordStatus" NOT NULL DEFAULT 'OPEN',
  "openedByUserId" UUID,
  "closedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessInvestigation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "BusinessInvestigationEvent" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "investigationId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessInvestigationEvent_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "BusinessObservation" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "investigationId" UUID,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "kind" VARCHAR(80) NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "detail" TEXT NOT NULL,
  "importance" "BusinessObservationImportance" NOT NULL DEFAULT 'INFO',
  "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessObservation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "BusinessFinding" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "investigationId" UUID,
  "idempotencyKey" VARCHAR(180) NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "explanation" TEXT NOT NULL,
  "status" "IntelligenceRecordStatus" NOT NULL DEFAULT 'OPEN',
  "confidence" DECIMAL(5,4),
  "method" VARCHAR(80) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BusinessFinding_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BusinessFinding_confidence_range" CHECK ("confidence" IS NULL OR ("confidence" >= 0 AND "confidence" <= 1))
);
CREATE TABLE "BusinessEventEvidence" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "eventId" UUID NOT NULL,
  "observationId" UUID,
  "findingId" UUID,
  "relationship" VARCHAR(40) NOT NULL DEFAULT 'supports',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BusinessEventEvidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BusinessEventEvidence_one_target" CHECK (("observationId" IS NOT NULL) <> ("findingId" IS NOT NULL))
);

CREATE UNIQUE INDEX "BusinessEvent_id_organizationId_key" ON "BusinessEvent"("id", "organizationId");
CREATE UNIQUE INDEX "BusinessEvent_organizationId_idempotencyKey_key" ON "BusinessEvent"("organizationId", "idempotencyKey");
CREATE INDEX "BusinessEvent_organizationId_createdAt_idx" ON "BusinessEvent"("organizationId", "createdAt");
CREATE INDEX "BusinessEvent_organizationId_category_createdAt_idx" ON "BusinessEvent"("organizationId", "category", "createdAt");
CREATE INDEX "BusinessEvent_organizationId_eventType_createdAt_idx" ON "BusinessEvent"("organizationId", "eventType", "createdAt");
CREATE INDEX "BusinessEvent_organizationId_sourceEntityType_sourceEntityI_idx" ON "BusinessEvent"("organizationId", "sourceEntityType", "sourceEntityId", "createdAt");
CREATE INDEX "BusinessEvent_organizationId_processingStatus_availableAt_c_idx" ON "BusinessEvent"("organizationId", "processingStatus", "availableAt", "createdAt");
CREATE UNIQUE INDEX "BusinessInvestigation_id_organizationId_key" ON "BusinessInvestigation"("id", "organizationId");
CREATE INDEX "BusinessInvestigation_organizationId_status_updatedAt_idx" ON "BusinessInvestigation"("organizationId", "status", "updatedAt");
CREATE UNIQUE INDEX "BusinessInvestigationEvent_organizationId_investigationId_e_key" ON "BusinessInvestigationEvent"("organizationId", "investigationId", "eventId");
CREATE INDEX "BusinessInvestigationEvent_organizationId_eventId_idx" ON "BusinessInvestigationEvent"("organizationId", "eventId");
CREATE UNIQUE INDEX "BusinessObservation_id_organizationId_key" ON "BusinessObservation"("id", "organizationId");
CREATE UNIQUE INDEX "BusinessObservation_organizationId_idempotencyKey_key" ON "BusinessObservation"("organizationId", "idempotencyKey");
CREATE INDEX "BusinessObservation_organizationId_importance_observedAt_idx" ON "BusinessObservation"("organizationId", "importance", "observedAt");
CREATE INDEX "BusinessObservation_organizationId_investigationId_idx" ON "BusinessObservation"("organizationId", "investigationId");
CREATE UNIQUE INDEX "BusinessFinding_id_organizationId_key" ON "BusinessFinding"("id", "organizationId");
CREATE UNIQUE INDEX "BusinessFinding_organizationId_idempotencyKey_key" ON "BusinessFinding"("organizationId", "idempotencyKey");
CREATE INDEX "BusinessFinding_organizationId_status_createdAt_idx" ON "BusinessFinding"("organizationId", "status", "createdAt");
CREATE INDEX "BusinessFinding_organizationId_investigationId_idx" ON "BusinessFinding"("organizationId", "investigationId");
CREATE UNIQUE INDEX "BusinessEventEvidence_organizationId_eventId_observationId_key" ON "BusinessEventEvidence"("organizationId", "eventId", "observationId");
CREATE UNIQUE INDEX "BusinessEventEvidence_organizationId_eventId_findingId_key" ON "BusinessEventEvidence"("organizationId", "eventId", "findingId");
CREATE INDEX "BusinessEventEvidence_organizationId_observationId_idx" ON "BusinessEventEvidence"("organizationId", "observationId");
CREATE INDEX "BusinessEventEvidence_organizationId_findingId_idx" ON "BusinessEventEvidence"("organizationId", "findingId");

ALTER TABLE "BusinessEvent" ADD CONSTRAINT "BusinessEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessInvestigation" ADD CONSTRAINT "BusinessInvestigation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessInvestigationEvent" ADD CONSTRAINT "BusinessInvestigationEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessInvestigationEvent" ADD CONSTRAINT "BusinessInvestigationEvent_investigationId_organizationId_fkey" FOREIGN KEY ("investigationId", "organizationId") REFERENCES "BusinessInvestigation"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessInvestigationEvent" ADD CONSTRAINT "BusinessInvestigationEvent_eventId_organizationId_fkey" FOREIGN KEY ("eventId", "organizationId") REFERENCES "BusinessEvent"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessObservation" ADD CONSTRAINT "BusinessObservation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessObservation" ADD CONSTRAINT "BusinessObservation_investigationId_organizationId_fkey" FOREIGN KEY ("investigationId", "organizationId") REFERENCES "BusinessInvestigation"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BusinessFinding" ADD CONSTRAINT "BusinessFinding_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessFinding" ADD CONSTRAINT "BusinessFinding_investigationId_organizationId_fkey" FOREIGN KEY ("investigationId", "organizationId") REFERENCES "BusinessInvestigation"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BusinessEventEvidence" ADD CONSTRAINT "BusinessEventEvidence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessEventEvidence" ADD CONSTRAINT "BusinessEventEvidence_eventId_organizationId_fkey" FOREIGN KEY ("eventId", "organizationId") REFERENCES "BusinessEvent"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessEventEvidence" ADD CONSTRAINT "BusinessEventEvidence_observationId_organizationId_fkey" FOREIGN KEY ("observationId", "organizationId") REFERENCES "BusinessObservation"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BusinessEventEvidence" ADD CONSTRAINT "BusinessEventEvidence_findingId_organizationId_fkey" FOREIGN KEY ("findingId", "organizationId") REFERENCES "BusinessFinding"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE FUNCTION reject_business_event_source_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."id" IS DISTINCT FROM NEW."id" OR OLD."organizationId" IS DISTINCT FROM NEW."organizationId" OR OLD."eventType" IS DISTINCT FROM NEW."eventType" OR OLD."category" IS DISTINCT FROM NEW."category" OR OLD."sourceEntityType" IS DISTINCT FROM NEW."sourceEntityType" OR OLD."sourceEntityId" IS DISTINCT FROM NEW."sourceEntityId" OR OLD."payload" IS DISTINCT FROM NEW."payload" OR OLD."actorUserId" IS DISTINCT FROM NEW."actorUserId" OR OLD."correlationId" IS DISTINCT FROM NEW."correlationId" OR OLD."idempotencyKey" IS DISTINCT FROM NEW."idempotencyKey" OR OLD."createdAt" IS DISTINCT FROM NEW."createdAt" THEN
    RAISE EXCEPTION 'Business event source fields are immutable';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "BusinessEvent_immutable_source" BEFORE UPDATE ON "BusinessEvent" FOR EACH ROW EXECUTE FUNCTION reject_business_event_source_mutation();

CREATE FUNCTION reject_business_event_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Business events cannot be deleted';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "BusinessEvent_immutable_delete" BEFORE DELETE ON "BusinessEvent" FOR EACH ROW EXECUTE FUNCTION reject_business_event_delete();

DO $$ DECLARE tenant_table TEXT; BEGIN
  FOREACH tenant_table IN ARRAY ARRAY['BusinessEvent', 'BusinessInvestigation', 'BusinessInvestigationEvent', 'BusinessObservation', 'BusinessFinding', 'BusinessEventEvidence'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tenant_table);
    EXECUTE format('CREATE POLICY organization_isolation ON %I USING ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid) WITH CHECK ("organizationId" = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid)', tenant_table);
  END LOOP;
END $$;
