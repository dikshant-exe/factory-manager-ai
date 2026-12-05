"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { generateOrganizationDecisions } from "@/features/decisions/server/generation";
import { cancelDecision, decideApproval, executeApprovedDecision, moveDecisionToReview } from "@/features/decisions/server/lifecycle";

const id = z.string().uuid();
const version = z.coerce.number().int().positive();
function input(form: FormData) { return { decisionId: id.parse(form.get("decisionId")), version: version.parse(form.get("version")) }; }
function destination(decisionId?: string, message?: string) { return `/decisions${decisionId ? `/${decisionId}` : ""}${message ? `?message=${encodeURIComponent(message.slice(0, 180))}` : ""}`; }

export async function generateDecisionsAction() {
  const result = await generateOrganizationDecisions();
  revalidatePath("/decisions");
  redirect(`/decisions?generated=${result.created}`);
}

export async function moveDecisionToReviewAction(form: FormData) {
  let value: ReturnType<typeof input>;
  let moved = false;
  try { value = input(form); moved = await moveDecisionToReview(value.decisionId, value.version); }
  catch (error) { redirect(destination(typeof form.get("decisionId") === "string" ? String(form.get("decisionId")) : undefined, error instanceof Error ? error.message : "The decision could not be moved to review.")); }
  revalidatePath("/decisions");
  redirect(destination(value.decisionId, moved ? "Decision moved to review." : "Decision expired; it can no longer be reviewed."));
}

export async function approveDecisionAction(form: FormData) {
  let value: ReturnType<typeof input>;
  let approved = false;
  try { value = input(form); approved = await decideApproval(value.decisionId, value.version, true); }
  catch (error) { redirect(destination(typeof form.get("decisionId") === "string" ? String(form.get("decisionId")) : undefined, error instanceof Error ? error.message : "Approval failed.")); }
  revalidatePath("/decisions");
  redirect(destination(value.decisionId, approved ? "Decision approved. Execution still requires an explicit action." : "Decision expired before approval."));
}

export async function rejectDecisionAction(form: FormData) {
  let value: ReturnType<typeof input>;
  let rejected = false;
  try {
    value = input(form);
    const reason = z.string().trim().min(8).max(1000).parse(form.get("reason"));
    rejected = await decideApproval(value.decisionId, value.version, false, reason);
  } catch (error) { redirect(destination(typeof form.get("decisionId") === "string" ? String(form.get("decisionId")) : undefined, error instanceof Error ? error.message : "A rejection reason is required.")); }
  revalidatePath("/decisions");
  redirect(destination(value.decisionId, rejected ? "Decision rejected with a recorded reason." : "Decision expired before rejection."));
}

export async function executeDecisionAction(form: FormData) {
  let value: ReturnType<typeof input>;
  let executionError: string | undefined;
  try { value = input(form); const result = await executeApprovedDecision(value.decisionId, value.version); if ("error" in result) executionError = result.error; }
  catch (error) { redirect(destination(typeof form.get("decisionId") === "string" ? String(form.get("decisionId")) : undefined, error instanceof Error ? error.message : "Execution failed.")); }
  revalidatePath("/decisions");
  redirect(destination(value.decisionId, executionError ?? "Authorized internal task created."));
}

export async function cancelDecisionAction(form: FormData) {
  let value: ReturnType<typeof input>;
  try { value = input(form); await cancelDecision(value.decisionId, value.version); }
  catch (error) { redirect(destination(typeof form.get("decisionId") === "string" ? String(form.get("decisionId")) : undefined, error instanceof Error ? error.message : "Cancellation failed.")); }
  revalidatePath("/decisions");
  redirect(destination(value.decisionId, "Decision cancelled."));
}
