/** Stable input/output seams for later intelligence modules; no engines are invoked in this milestone. */
export type VerifiedEvidence = {
  organizationId: string;
  eventIds: readonly string[];
  asOf: Date;
};

export interface AnomalyEngine<Input = unknown, Output = unknown> {
  detect(input: Input, evidence: VerifiedEvidence): Promise<Output>;
}

export interface PredictionEngine<Input = unknown, Output = unknown> {
  predict(input: Input, evidence: VerifiedEvidence): Promise<Output>;
}

export interface SimulationEngine<Input = unknown, Output = unknown> {
  simulate(input: Input, evidence: VerifiedEvidence): Promise<Output>;
}

export interface DecisionEngine<Input = unknown, Output = unknown> {
  recommend(input: Input, evidence: VerifiedEvidence): Promise<Output>;
}

export interface ExecutionEngine<Input = unknown, Output = unknown> {
  execute(input: Input, evidence: VerifiedEvidence): Promise<Output>;
}
