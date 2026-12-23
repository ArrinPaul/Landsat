'use server';

import { z } from 'zod';
import { generateJson, LONG_ANSWER_TOKENS, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';
import { describeClimateQuality, getCrossCheckedClimate } from '@/lib/data/climate-cross-check';
import { describeConditions, getGrowingConditions } from '@/lib/data/growing-conditions';

export type PlanCropsInput = { latitude: number; longitude: number };

const PlanCropsOutputSchema = z.object({
  suitableCrops: z.array(z.object({ name: z.string(), reason: z.string() })).min(1),
  plantingWindow: z.object({ start: z.string(), end: z.string() }),
  cooperativeFarmingSuggestion: z.string(),
});
export type PlanCropsOutput = z.infer<typeof PlanCropsOutputSchema>;

export async function planCrops({ latitude, longitude }: PlanCropsInput): Promise<PlanCropsOutput> {
  const [conditions, climate] = await Promise.all([
    getGrowingConditions(latitude, longitude, 365),
    getCrossCheckedClimate(latitude, longitude),
  ]);

  return generateJson(PlanCropsOutputSchema, {
    flow: 'crop-plan',
    maxTokens: LONG_ANSWER_TOKENS,
    prompt: `You are an agronomist. Recommend three to five crops for the next planting season at this farm, best first.

Today: ${new Date().toISOString().slice(0, 10)}
Location: latitude ${latitude}, longitude ${longitude}
Measurements:
${describeConditions(conditions)}
- ${describeClimateQuality(climate)}

${USE_ONLY_GIVEN_DATA} Each reason must refer to the measurements. If rainfall is too low for rain-fed farming, say irrigation is required.

Format:
{
  "suitableCrops": [{"name": "<crop>", "reason": "<why, citing the measurements>"}],
  "plantingWindow": {"start": "<e.g. Mid-April>", "end": "<e.g. Late May>"},
  "cooperativeFarmingSuggestion": "<one practical suggestion for neighbouring farmers>"
}`,
  });
}
