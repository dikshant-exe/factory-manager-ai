"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { processOrganizationEvents, replayFailedOrganizationEvent } from "@/features/perception/server/processor";

export async function processEventsAction() {
  await processOrganizationEvents();
  revalidatePath("/perception");
  revalidatePath("/intelligence");
}

export async function replayFailedEventAction(formData: FormData) {
  const parsed = z.object({ id: z.string().uuid() }).safeParse({ id: formData.get("id") });
  if (!parsed.success) return;
  const result = await replayFailedOrganizationEvent(parsed.data.id);
  if (result.count) revalidatePath("/perception");
}
