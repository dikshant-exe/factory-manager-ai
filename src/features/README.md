# Feature modules

Add product areas here as they are implemented. Keep each feature's UI, validation, and server-side logic close together; share only genuinely reusable pieces through `components/` and `lib/`.

Decision and Execution Engine logic lives in `decisions/`: deterministic recommendation generation, evidence fingerprints, lifecycle validation, approval workflows, and an allowlisted transactional action registry. Current execution creates internal review tasks only. The migration is prepared but unapplied, and PostgreSQL behavior has not been verified.
