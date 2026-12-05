"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { withOrganizationAuthorization } from "@/lib/auth/access";
import { archiveSimulationSchema, saveSimulationScenarioSchema, simulationConfigurationSchema, runSimulationSchema } from "@/features/simulation/schemas";
import { runSimulationBatch } from "@/features/simulation/server/engine";

export type SimulationActionState = { error?: string; message?: string };
const text = (form: FormData, key: string) => typeof form.get(key) === "string" ? String(form.get(key)).trim() : "";
const fail = (error: unknown) => ({ error: error instanceof Error ? error.message.replace(/^SIM:/, "") : "The simulation request could not be completed." });
const json = (value: unknown) => value as Prisma.InputJsonValue;

function readConfiguration(form: FormData) {
  const selectedCategories = form.getAll("expenseCategory").map((value) => typeof value === "string" ? value.trim() : "");
  const percentages = form.getAll("expensePercent");
  const fixedChanges = form.getAll("expenseFixedMonthly");
  const expenseAdjustments = selectedCategories.flatMap((category, index) => category ? [{ category, percentChange: typeof percentages[index] === "string" && percentages[index] ? percentages[index] : "0", monthlyFixedChange: typeof fixedChanges[index] === "string" && fixedChanges[index] ? fixedChanges[index] : "0" }] : []);
  return simulationConfigurationSchema.safeParse({
    salesVolumePercent: text(form, "salesVolumePercent") || "0",
    sellingPricePercent: text(form, "sellingPricePercent") || "0",
    purchaseCostPercent: text(form, "purchaseCostPercent") || "0",
    supplierId: text(form, "supplierId") || undefined,
    expenseAdjustments,
  });
}

export async function saveSimulationScenarioAction(_state: SimulationActionState, form: FormData): Promise<SimulationActionState> {
  const config = readConfiguration(form);
  if (!config.success) return { error: config.error.issues[0]?.message ?? "Review the scenario assumptions." };
  const parsed = saveSimulationScenarioSchema.safeParse({ scenarioId: text(form, "scenarioId") || undefined, type: text(form, "type"), name: text(form, "name"), description: text(form, "description") || undefined, configuration: config.data });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Review the scenario details." };
  try {
    await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
      const supplierId = parsed.data.configuration.supplierId;
      if (supplierId && !(await tx.supplier.findFirst({ where: { id: supplierId, organizationId: actor.organizationId }, select: { id: true } }))) throw new Error("SIM:Choose a supplier in your active organization.");
      if (parsed.data.scenarioId) {
        const current = await tx.simulationScenario.findFirst({ where: { id: parsed.data.scenarioId, organizationId: actor.organizationId, isArchived: false }, select: { id: true } });
        if (!current) throw new Error("SIM:That scenario is unavailable in this organization.");
        await tx.simulationScenario.update({ where: { id_organizationId: { id: current.id, organizationId: actor.organizationId } }, data: { type: parsed.data.type, name: parsed.data.name, description: parsed.data.description, configuration: json(parsed.data.configuration), version: { increment: 1 } } });
      } else {
        await tx.simulationScenario.create({ data: { organizationId: actor.organizationId, createdByUserId: actor.userId, type: parsed.data.type, name: parsed.data.name, description: parsed.data.description, configuration: json(parsed.data.configuration) } });
      }
    });
    revalidatePath("/simulations");
    return { message: "Scenario saved. Existing simulation runs remain unchanged." };
  } catch (error) { return fail(error); }
}

export async function archiveSimulationScenarioAction(form: FormData) {
  const parsed = archiveSimulationSchema.safeParse({ scenarioId: text(form, "scenarioId") });
  if (!parsed.success) return;
  await withOrganizationAuthorization(["OWNER", "ADMIN"], async (tx, actor) => {
    await tx.simulationScenario.updateMany({ where: { id: parsed.data.scenarioId, organizationId: actor.organizationId, isArchived: false }, data: { isArchived: true, version: { increment: 1 } } });
  });
  revalidatePath("/simulations");
}

export async function runSimulationAction(form: FormData) {
  const parsed = runSimulationSchema.safeParse({ requestKey: text(form, "requestKey"), scenarioIds: form.getAll("scenarioIds").filter((value): value is string => typeof value === "string") });
  if (!parsed.success) redirect("/simulations?error=invalid-selection");
  let requestKey = "";
  try {
    const result = await runSimulationBatch(parsed.data.requestKey, parsed.data.scenarioIds);
    requestKey = result.requestKey;
  } catch (error) {
    const message = error instanceof Error ? error.message.replace(/^SIM:/, "") : "The simulation could not be run.";
    redirect(`/simulations?error=${encodeURIComponent(message.slice(0, 180))}`);
  }
  revalidatePath("/simulations");
  redirect(`/simulations?batch=${requestKey}`);
}
