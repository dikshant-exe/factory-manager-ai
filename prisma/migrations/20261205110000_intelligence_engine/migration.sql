CREATE TYPE "IntelligenceFindingSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "IntelligenceImpactKind" AS ENUM ('CONFIRMED', 'ESTIMATED', 'UNQUANTIFIED');
CREATE TYPE "IntelligenceFindingActivityType" AS ENUM ('DETECTED', 'UPDATED', 'INVESTIGATION_STARTED', 'ACKNOWLEDGED', 'RESOLVED', 'REOPENED', 'DISMISSED');

ALTER TABLE "BusinessFinding"
  ADD COLUMN "severity" "IntelligenceFindingSeverity" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "impactKind" "IntelligenceImpactKind" NOT NULL DEFAULT 'UNQUANTIFIED',
  ADD COLUMN "financialImpact" DECIMAL(19,4),
  ADD COLUMN "impactCurrency" CHAR(3),
  ADD COLUMN "calculation" JSONB,
  ADD COLUMN "firstDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "lastDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "acknowledgedAt" TIMESTAMP(3),
  ADD COLUMN "acknowledgedByUserId" UUID,
  ADD COLUMN "resolvedAt" TIMESTAMP(3),
  ADD CONSTRAINT "BusinessFinding_financial_impact_nonnegative" CHECK ("financialImpact" IS NULL OR "financialImpact" >= 0),
  ADD CONSTRAINT "BusinessFinding_impact_currency_required" CHECK (("financialImpact" IS NULL AND "impactCurrency" IS NULL) OR ("financialImpact" IS NOT NULL AND "impactCurrency" IS NOT NULL)),
  ADD CONSTRAINT "BusinessFinding_acknowledgement_pair" CHECK (("acknowledgedAt" IS NULL) = ("acknowledgedByUserId" IS NULL));

ALTER TABLE "BusinessInvestigation" ADD COLUMN "idempotencyKey" VARCHAR(200);
CREATE UNIQUE INDEX "BusinessInvestigation_organizationId_idempotencyKey_key" ON "BusinessInvestigation"("organizationId", "idempotencyKey");

DROP INDEX "BusinessFinding_organizationId_status_createdAt_idx";
CREATE INDEX "BusinessFinding_status_severity_last_idx" ON "BusinessFinding"("organizationId", "status", "severity", "lastDetectedAt");
CREATE INDEX "BusinessFinding_organizationId_impactKind_financialImpact_idx" ON "BusinessFinding"("organizationId", "impactKind", "financialImpact");
ALTER TABLE "BusinessFinding" ADD CONSTRAINT "BusinessFinding_acknowledgedByUserId_fkey" FOREIGN KEY ("acknowledgedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "IntelligenceFindingActivity" (
  "id" UUID NOT NULL,
  "organizationId" UUID NOT NULL,
  "findingId" UUID NOT NULL,
  "activity" "IntelligenceFindingActivityType" NOT NULL,
  "idempotencyKey" VARCHAR(240) NOT NULL,
  "actorUserId" UUID,
  "detail" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "IntelligenceFindingActivity_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "IntelligenceFindingActivity_finding_created_idx" ON "IntelligenceFindingActivity"("organizationId", "findingId", "createdAt");
CREATE INDEX "IntelligenceFindingActivity_activity_created_idx" ON "IntelligenceFindingActivity"("organizationId", "activity", "createdAt");
CREATE UNIQUE INDEX "IntelligenceFindingActivity_organizationId_idempotencyKey_key" ON "IntelligenceFindingActivity"("organizationId", "idempotencyKey");
ALTER TABLE "IntelligenceFindingActivity" ADD CONSTRAINT "IntelligenceFindingActivity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntelligenceFindingActivity" ADD CONSTRAINT "IntelligenceFindingActivity_findingId_organizationId_fkey" FOREIGN KEY ("findingId", "organizationId") REFERENCES "BusinessFinding"("id", "organizationId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IntelligenceFindingActivity" ADD CONSTRAINT "IntelligenceFindingActivity_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "IntelligenceFindingActivity" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IntelligenceFindingActivity" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation ON "IntelligenceFindingActivity"
  USING ("organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')::uuid)
  WITH CHECK ("organizationId" = NULLIF(current_setting('app.current_organization_id', true), '')::uuid);

CREATE FUNCTION reject_intelligence_activity_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' OR pg_trigger_depth() <= 1 THEN
    RAISE EXCEPTION 'Intelligence finding activities are immutable';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "IntelligenceFindingActivity_immutable_update" BEFORE UPDATE OR DELETE ON "IntelligenceFindingActivity" FOR EACH ROW EXECUTE FUNCTION reject_intelligence_activity_mutation();
