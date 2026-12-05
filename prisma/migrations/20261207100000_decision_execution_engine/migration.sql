CREATE TYPE "DecisionStatus" AS ENUM ('DETECTED','PROPOSED','UNDER_REVIEW','APPROVED','REJECTED','EXECUTING','COMPLETED','FAILED','CANCELLED','EXPIRED');
CREATE TYPE "DecisionCategory" AS ENUM ('INVENTORY','SUPPLIER','EXPENSE','SALES','OPERATIONS','SCENARIO_REVIEW');
CREATE TYPE "DecisionActionType" AS ENUM ('INVENTORY_REORDER_REVIEW','INVENTORY_INVESTIGATION','SUPPLIER_REVIEW','EXPENSE_REVIEW','SALES_REVIEW','SCENARIO_REVIEW');
CREATE TYPE "DecisionActivityType" AS ENUM ('DETECTED','PROPOSED','UNDER_REVIEW','APPROVED','REJECTED','EXECUTING','COMPLETED','FAILED','CANCELLED','EXPIRED');
CREATE TYPE "DecisionEvidenceType" AS ENUM ('FINDING','FORECAST','SIMULATION','BUSINESS_EVENT');
CREATE TYPE "DecisionApprovalStatus" AS ENUM ('APPROVED','REJECTED');
CREATE TYPE "ExecutionStatus" AS ENUM ('QUEUED','EXECUTING','COMPLETED','FAILED','CANCELLED');
CREATE TYPE "ExecutionActivityType" AS ENUM ('QUEUED','STARTED','COMPLETED','FAILED','CANCELLED');
CREATE TYPE "OperationalTaskStatus" AS ENUM ('OPEN','IN_PROGRESS','COMPLETED','CANCELLED');

CREATE TABLE "Decision" (
"id" UUID NOT NULL,"organizationId" UUID NOT NULL,"identityKey" VARCHAR(200) NOT NULL,"status" "DecisionStatus" NOT NULL DEFAULT 'DETECTED',"category" "DecisionCategory" NOT NULL,"severity" "IntelligenceFindingSeverity" NOT NULL,"priority" INTEGER NOT NULL DEFAULT 50,"title" VARCHAR(180) NOT NULL,"explanation" TEXT NOT NULL,"expectedBenefits" JSONB NOT NULL,"possibleRisks" JSONB NOT NULL,"recommendedAction" VARCHAR(500) NOT NULL,"actionType" "DecisionActionType" NOT NULL,"actionParameters" JSONB NOT NULL,"parametersHash" CHAR(64) NOT NULL,"estimatedImpact" DECIMAL(19,4),"impactCurrency" CHAR(3),"impactKind" "IntelligenceImpactKind" NOT NULL DEFAULT 'UNQUANTIFIED',"confidence" DECIMAL(5,4),"dataQuality" JSONB NOT NULL,"version" INTEGER NOT NULL DEFAULT 1,"createdByUserId" UUID NOT NULL,"expiresAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,
CONSTRAINT "Decision_pkey" PRIMARY KEY ("id"),CONSTRAINT "Decision_version_check" CHECK ("version">0),CONSTRAINT "Decision_priority_check" CHECK ("priority" BETWEEN 0 AND 100),CONSTRAINT "Decision_confidence_check" CHECK ("confidence" IS NULL OR ("confidence">=0 AND "confidence"<=1)));
CREATE UNIQUE INDEX "Decision_id_organizationId_key" ON "Decision"("id","organizationId");
CREATE UNIQUE INDEX "Decision_organizationId_identityKey_key" ON "Decision"("organizationId","identityKey");
CREATE INDEX "Decision_organizationId_status_priority_createdAt_idx" ON "Decision"("organizationId","status","priority","createdAt");
CREATE INDEX "Decision_organizationId_category_status_createdAt_idx" ON "Decision"("organizationId","category","status","createdAt");
CREATE INDEX "Decision_organizationId_expiresAt_idx" ON "Decision"("organizationId","expiresAt");
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Decision" ADD CONSTRAINT "Decision_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "DecisionEvidence" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"decisionId" UUID NOT NULL,"type" "DecisionEvidenceType" NOT NULL,"sourceId" UUID NOT NULL,"findingId" UUID,"forecastSnapshotId" UUID,"simulationRunId" UUID,"businessEventId" UUID,"note" VARCHAR(500),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "DecisionEvidence_pkey" PRIMARY KEY ("id"),CONSTRAINT "DecisionEvidence_one_source_check" CHECK (("type"='FINDING' AND "findingId"="sourceId" AND "forecastSnapshotId" IS NULL AND "simulationRunId" IS NULL AND "businessEventId" IS NULL) OR ("type"='FORECAST' AND "forecastSnapshotId"="sourceId" AND "findingId" IS NULL AND "simulationRunId" IS NULL AND "businessEventId" IS NULL) OR ("type"='SIMULATION' AND "simulationRunId"="sourceId" AND "findingId" IS NULL AND "forecastSnapshotId" IS NULL AND "businessEventId" IS NULL) OR ("type"='BUSINESS_EVENT' AND "businessEventId"="sourceId" AND "findingId" IS NULL AND "forecastSnapshotId" IS NULL AND "simulationRunId" IS NULL)));
CREATE UNIQUE INDEX "DecisionEvidence_id_organizationId_key" ON "DecisionEvidence"("id","organizationId");
CREATE UNIQUE INDEX "DecisionEvidence_id_decisionId_organizationId_key" ON "DecisionEvidence"("id","decisionId","organizationId");
CREATE UNIQUE INDEX "DecisionEvidence_organizationId_decisionId_type_sourceId_key" ON "DecisionEvidence"("organizationId","decisionId","type","sourceId");
CREATE INDEX "DecisionEvidence_organizationId_decisionId_type_idx" ON "DecisionEvidence"("organizationId","decisionId","type");
CREATE INDEX "DecisionEvidence_organizationId_findingId_idx" ON "DecisionEvidence"("organizationId","findingId");
CREATE INDEX "DecisionEvidence_organizationId_forecastSnapshotId_idx" ON "DecisionEvidence"("organizationId","forecastSnapshotId");
CREATE INDEX "DecisionEvidence_organizationId_simulationRunId_idx" ON "DecisionEvidence"("organizationId","simulationRunId");
CREATE INDEX "DecisionEvidence_organizationId_businessEventId_idx" ON "DecisionEvidence"("organizationId","businessEventId");
ALTER TABLE "DecisionEvidence" ADD CONSTRAINT "DecisionEvidence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DecisionEvidence" ADD CONSTRAINT "DecisionEvidence_decisionId_organizationId_fkey" FOREIGN KEY ("decisionId","organizationId") REFERENCES "Decision"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DecisionEvidence" ADD CONSTRAINT "DecisionEvidence_findingId_organizationId_fkey" FOREIGN KEY ("findingId","organizationId") REFERENCES "BusinessFinding"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DecisionEvidence" ADD CONSTRAINT "DecisionEvidence_forecastSnapshotId_organizationId_fkey" FOREIGN KEY ("forecastSnapshotId","organizationId") REFERENCES "ForecastSnapshot"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DecisionEvidence" ADD CONSTRAINT "DecisionEvidence_simulationRunId_organizationId_fkey" FOREIGN KEY ("simulationRunId","organizationId") REFERENCES "SimulationRun"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DecisionEvidence" ADD CONSTRAINT "DecisionEvidence_businessEventId_organizationId_fkey" FOREIGN KEY ("businessEventId","organizationId") REFERENCES "BusinessEvent"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "DecisionActivity" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"decisionId" UUID NOT NULL,"activity" "DecisionActivityType" NOT NULL,"idempotencyKey" VARCHAR(240) NOT NULL,"fromStatus" "DecisionStatus","toStatus" "DecisionStatus" NOT NULL,"actorUserId" UUID,"reason" TEXT,"detail" JSONB,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "DecisionActivity_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "DecisionActivity_organizationId_idempotencyKey_key" ON "DecisionActivity"("organizationId","idempotencyKey");
CREATE INDEX "DecisionActivity_organizationId_decisionId_createdAt_idx" ON "DecisionActivity"("organizationId","decisionId","createdAt");
ALTER TABLE "DecisionActivity" ADD CONSTRAINT "DecisionActivity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DecisionActivity" ADD CONSTRAINT "DecisionActivity_decisionId_organizationId_fkey" FOREIGN KEY ("decisionId","organizationId") REFERENCES "Decision"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DecisionActivity" ADD CONSTRAINT "DecisionActivity_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "DecisionApproval" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"decisionId" UUID NOT NULL,"status" "DecisionApprovalStatus" NOT NULL,"decisionVersion" INTEGER NOT NULL,"parametersHash" CHAR(64) NOT NULL,"approverUserId" UUID NOT NULL,"reason" TEXT,"expiresAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "DecisionApproval_pkey" PRIMARY KEY ("id"),CONSTRAINT "DecisionApproval_version_check" CHECK ("decisionVersion">0));
CREATE UNIQUE INDEX "DecisionApproval_id_organizationId_key" ON "DecisionApproval"("id","organizationId");
CREATE UNIQUE INDEX "DecisionApproval_id_decisionId_organizationId_key" ON "DecisionApproval"("id","decisionId","organizationId");
CREATE INDEX "DecisionApproval_organizationId_decisionId_createdAt_idx" ON "DecisionApproval"("organizationId","decisionId","createdAt");
CREATE INDEX "DecisionApproval_organizationId_status_expiresAt_idx" ON "DecisionApproval"("organizationId","status","expiresAt");
ALTER TABLE "DecisionApproval" ADD CONSTRAINT "DecisionApproval_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DecisionApproval" ADD CONSTRAINT "DecisionApproval_decisionId_organizationId_fkey" FOREIGN KEY ("decisionId","organizationId") REFERENCES "Decision"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DecisionApproval" ADD CONSTRAINT "DecisionApproval_approverUserId_fkey" FOREIGN KEY ("approverUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Execution" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"decisionId" UUID NOT NULL,"approvalId" UUID NOT NULL,"status" "ExecutionStatus" NOT NULL DEFAULT 'QUEUED',"idempotencyKey" VARCHAR(240) NOT NULL,"actionType" "DecisionActionType" NOT NULL,"parametersHash" CHAR(64) NOT NULL,"requestedByUserId" UUID NOT NULL,"result" JSONB,"error" TEXT,"retryable" BOOLEAN NOT NULL DEFAULT false,"startedAt" TIMESTAMP(3),"completedAt" TIMESTAMP(3),"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "Execution_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "Execution_id_organizationId_key" ON "Execution"("id","organizationId");
CREATE UNIQUE INDEX "Execution_id_decisionId_organizationId_key" ON "Execution"("id","decisionId","organizationId");
CREATE UNIQUE INDEX "Execution_organizationId_idempotencyKey_key" ON "Execution"("organizationId","idempotencyKey");
CREATE INDEX "Execution_organizationId_decisionId_createdAt_idx" ON "Execution"("organizationId","decisionId","createdAt");
CREATE INDEX "Execution_organizationId_status_createdAt_idx" ON "Execution"("organizationId","status","createdAt");
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_decisionId_organizationId_fkey" FOREIGN KEY ("decisionId","organizationId") REFERENCES "Decision"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_approvalId_organizationId_fkey" FOREIGN KEY ("approvalId","decisionId","organizationId") REFERENCES "DecisionApproval"("id","decisionId","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Execution" ADD CONSTRAINT "Execution_requestedByUserId_fkey" FOREIGN KEY ("requestedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ExecutionActivity" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"executionId" UUID NOT NULL,"activity" "ExecutionActivityType" NOT NULL,"idempotencyKey" VARCHAR(240) NOT NULL,"actorUserId" UUID,"detail" JSONB,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "ExecutionActivity_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "ExecutionActivity_organizationId_idempotencyKey_key" ON "ExecutionActivity"("organizationId","idempotencyKey");
CREATE INDEX "ExecutionActivity_organizationId_executionId_createdAt_idx" ON "ExecutionActivity"("organizationId","executionId","createdAt");
ALTER TABLE "ExecutionActivity" ADD CONSTRAINT "ExecutionActivity_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExecutionActivity" ADD CONSTRAINT "ExecutionActivity_executionId_organizationId_fkey" FOREIGN KEY ("executionId","organizationId") REFERENCES "Execution"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExecutionActivity" ADD CONSTRAINT "ExecutionActivity_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ExecutionEvidence" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"executionId" UUID NOT NULL,"decisionEvidenceId" UUID NOT NULL,"decisionId" UUID NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,CONSTRAINT "ExecutionEvidence_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "ExecutionEvidence_organizationId_executionId_decisionEvidenceId_key" ON "ExecutionEvidence"("organizationId","executionId","decisionEvidenceId");
CREATE INDEX "ExecutionEvidence_organizationId_decisionEvidenceId_idx" ON "ExecutionEvidence"("organizationId","decisionEvidenceId");
ALTER TABLE "ExecutionEvidence" ADD CONSTRAINT "ExecutionEvidence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExecutionEvidence" ADD CONSTRAINT "ExecutionEvidence_executionId_organizationId_fkey" FOREIGN KEY ("executionId","decisionId","organizationId") REFERENCES "Execution"("id","decisionId","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExecutionEvidence" ADD CONSTRAINT "ExecutionEvidence_decisionEvidenceId_decisionId_organizationId_fkey" FOREIGN KEY ("decisionEvidenceId","decisionId","organizationId") REFERENCES "DecisionEvidence"("id","decisionId","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "OperationalTask" ("id" UUID NOT NULL,"organizationId" UUID NOT NULL,"decisionId" UUID NOT NULL,"executionId" UUID NOT NULL,"type" "DecisionActionType" NOT NULL,"status" "OperationalTaskStatus" NOT NULL DEFAULT 'OPEN',"idempotencyKey" VARCHAR(240) NOT NULL,"title" VARCHAR(180) NOT NULL,"description" TEXT NOT NULL,"parameters" JSONB NOT NULL,"createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,"updatedAt" TIMESTAMP(3) NOT NULL,CONSTRAINT "OperationalTask_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "OperationalTask_id_organizationId_key" ON "OperationalTask"("id","organizationId");
CREATE UNIQUE INDEX "OperationalTask_organizationId_idempotencyKey_key" ON "OperationalTask"("organizationId","idempotencyKey");
CREATE UNIQUE INDEX "OperationalTask_executionId_organizationId_key" ON "OperationalTask"("executionId","organizationId");
CREATE UNIQUE INDEX "OperationalTask_executionId_decisionId_organizationId_key" ON "OperationalTask"("executionId","decisionId","organizationId");
CREATE INDEX "OperationalTask_organizationId_status_createdAt_idx" ON "OperationalTask"("organizationId","status","createdAt");
CREATE INDEX "OperationalTask_organizationId_decisionId_createdAt_idx" ON "OperationalTask"("organizationId","decisionId","createdAt");
ALTER TABLE "OperationalTask" ADD CONSTRAINT "OperationalTask_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OperationalTask" ADD CONSTRAINT "OperationalTask_decisionId_organizationId_fkey" FOREIGN KEY ("decisionId","organizationId") REFERENCES "Decision"("id","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OperationalTask" ADD CONSTRAINT "OperationalTask_executionId_organizationId_fkey" FOREIGN KEY ("executionId","decisionId","organizationId") REFERENCES "Execution"("id","decisionId","organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Decision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Decision" FORCE ROW LEVEL SECURITY;
CREATE POLICY organization_isolation ON "Decision" USING ("organizationId"=NULLIF(current_setting('app.current_organization_id',true),'')::uuid) WITH CHECK ("organizationId"=NULLIF(current_setting('app.current_organization_id',true),'')::uuid);
DO $$ DECLARE t TEXT; BEGIN FOREACH t IN ARRAY ARRAY['DecisionEvidence','DecisionActivity','DecisionApproval','Execution','ExecutionActivity','ExecutionEvidence','OperationalTask'] LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t); EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t); EXECUTE format('CREATE POLICY organization_isolation ON %I USING ("organizationId"=NULLIF(current_setting(''app.current_organization_id'',true),'''')::uuid) WITH CHECK ("organizationId"=NULLIF(current_setting(''app.current_organization_id'',true),'''')::uuid)',t); END LOOP; END $$;

CREATE FUNCTION reject_decision_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Decision approvals, evidence, and activity history are immutable'; END $$;
CREATE TRIGGER "DecisionEvidence_immutable" BEFORE UPDATE OR DELETE ON "DecisionEvidence" FOR EACH ROW EXECUTE FUNCTION reject_decision_history_mutation();
CREATE TRIGGER "DecisionActivity_immutable" BEFORE UPDATE OR DELETE ON "DecisionActivity" FOR EACH ROW EXECUTE FUNCTION reject_decision_history_mutation();
CREATE TRIGGER "DecisionApproval_immutable" BEFORE UPDATE OR DELETE ON "DecisionApproval" FOR EACH ROW EXECUTE FUNCTION reject_decision_history_mutation();
CREATE TRIGGER "ExecutionActivity_immutable" BEFORE UPDATE OR DELETE ON "ExecutionActivity" FOR EACH ROW EXECUTE FUNCTION reject_decision_history_mutation();
CREATE TRIGGER "ExecutionEvidence_immutable" BEFORE UPDATE OR DELETE ON "ExecutionEvidence" FOR EACH ROW EXECUTE FUNCTION reject_decision_history_mutation();
CREATE FUNCTION guard_decision_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."organizationId"<>OLD."organizationId" OR NEW."identityKey"<>OLD."identityKey" OR NEW."category"<>OLD."category" OR NEW."severity"<>OLD."severity" OR NEW."priority"<>OLD."priority" OR NEW."title"<>OLD."title" OR NEW."explanation"<>OLD."explanation" OR NEW."expectedBenefits"<>OLD."expectedBenefits" OR NEW."possibleRisks"<>OLD."possibleRisks" OR NEW."recommendedAction"<>OLD."recommendedAction" OR NEW."actionType"<>OLD."actionType" OR NEW."actionParameters"<>OLD."actionParameters" OR NEW."parametersHash"<>OLD."parametersHash" OR NEW."estimatedImpact" IS DISTINCT FROM OLD."estimatedImpact" OR NEW."impactCurrency" IS DISTINCT FROM OLD."impactCurrency" OR NEW."impactKind"<>OLD."impactKind" OR NEW."confidence" IS DISTINCT FROM OLD."confidence" OR NEW."dataQuality"<>OLD."dataQuality" OR NEW."createdByUserId"<>OLD."createdByUserId" OR NEW."expiresAt" IS DISTINCT FROM OLD."expiresAt" OR NEW."version"<>OLD."version"+1 THEN RAISE EXCEPTION 'Decision content is immutable; only a versioned state transition is allowed'; END IF;
 IF NOT ((OLD."status"='DETECTED' AND NEW."status" IN ('PROPOSED','CANCELLED','EXPIRED')) OR (OLD."status"='PROPOSED' AND NEW."status" IN ('UNDER_REVIEW','CANCELLED','EXPIRED')) OR (OLD."status"='UNDER_REVIEW' AND NEW."status" IN ('APPROVED','REJECTED','CANCELLED','EXPIRED')) OR (OLD."status"='APPROVED' AND NEW."status" IN ('EXECUTING','CANCELLED','EXPIRED')) OR (OLD."status"='EXECUTING' AND NEW."status" IN ('COMPLETED','FAILED','CANCELLED'))) THEN RAISE EXCEPTION 'Invalid decision lifecycle transition'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "Decision_transition_guard" BEFORE UPDATE ON "Decision" FOR EACH ROW EXECUTE FUNCTION guard_decision_transition();

CREATE FUNCTION protect_execution_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Execution history cannot be deleted'; END IF;
 IF NEW."organizationId"<>OLD."organizationId" OR NEW."decisionId"<>OLD."decisionId" OR NEW."approvalId"<>OLD."approvalId" OR NEW."idempotencyKey"<>OLD."idempotencyKey" OR NEW."actionType"<>OLD."actionType" OR NEW."parametersHash"<>OLD."parametersHash" THEN RAISE EXCEPTION 'Execution identity is immutable'; END IF;
 IF OLD."status"<>'EXECUTING' OR NEW."status" NOT IN ('COMPLETED','FAILED','CANCELLED') THEN RAISE EXCEPTION 'Execution records may only transition once to a terminal status'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER "Execution_identity_guard" BEFORE UPDATE OR DELETE ON "Execution" FOR EACH ROW EXECUTE FUNCTION protect_execution_identity();
