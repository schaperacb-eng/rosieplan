"use server";

import { createClient } from "@/lib/supabase/server";
import {
  isSetupGuideStatus,
  normalizeAcknowledgedSteps,
  type SetupGuideStatus,
} from "@/lib/setup-guide/progress";
import { isSetupGuideStepId, type SetupGuideStepId } from "@/lib/setup-guide/steps";

export type SetupGuideSaveInput = {
  status: SetupGuideStatus;
  currentStep: SetupGuideStepId;
  acknowledgedSteps: readonly string[];
};

export async function saveSetupGuideState(
  input: SetupGuideSaveInput,
): Promise<{ error?: string }> {
  if (!isSetupGuideStatus(input.status) || !isSetupGuideStepId(input.currentStep)) {
    return { error: "That setup step could not be saved." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "You need to be signed in to save the setup guide." };
  }

  const acknowledgedSteps = normalizeAcknowledgedSteps(input.acknowledgedSteps);
  const { error } = await supabase.from("user_onboarding").upsert(
    {
      user_id: user.id,
      status: input.status,
      current_step: input.currentStep,
      acknowledged_steps: acknowledgedSteps,
    },
    { onConflict: "user_id" },
  );

  if (error) {
    return { error: "Your place in the setup guide could not be saved." };
  }

  return {};
}
