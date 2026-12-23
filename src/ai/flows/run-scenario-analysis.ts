'use server';

import { z } from 'zod';
import { generateJson, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';
import { describeConditions, getGrowingConditions } from '@/lib/data/growing-conditions';

export type ScenarioAnalysisInput = {
  latitude: number;
  longitude: number;
  scenarioDescription: string;
};

const ScenarioSchema = z.object({
  scenario: z.string().min(1),
  likelyImpact: z.string().min(1),
});
export type ScenarioAnalysisOutput = z.infer<typeof ScenarioSchema>;

export async function runScenarioAnalysis(
  input: ScenarioAnalysisInput
): Promise<ScenarioAnalysisOutput> {
  const conditions = await getGrowingConditions(input.latitude, input.longitude, 365);
  return generateJson(ScenarioSchema, {
    flow: 'scenario',
    prompt: `You are an environmental scientist and agronomist. Explain the likely effects of a hypothetical change at this place.

Scenario: ${input.scenarioDescription}
Location: latitude ${input.latitude}, longitude ${input.longitude}
Conditions today:
${describeConditions(conditions)}

${USE_ONLY_GIVEN_DATA} Cover vegetation, water, local crops and knock-on effects. Start from the conditions above, and say plainly what is uncertain.

Format: {"scenario": "<the scenario in one line>", "likelyImpact": "<explanation>"}`,
  });
}
