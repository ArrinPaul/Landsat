'use server';

import { z } from 'zod';
import { generateJson, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';
import { describeConditions, getGrowingConditions } from '@/lib/data/growing-conditions';
import { languageName } from '@/lib/languages';

export type SuggestCropInput = {
  latitude: number;
  longitude: number;
  climateDescription: string;
  currentCrop?: string;
  language?: string;
};

const SuggestionSchema = z.object({
  suggestedCrop: z.string().min(1),
  reasoning: z.string().min(1),
  alternativeCrop: z.string().nullish(),
});

export type SuggestCropOutput = z.infer<typeof SuggestionSchema> & {
  /** Measured, never taken from the AI's answer. null when unavailable. */
  soilTexture: string | null;
  moistureLevel: 'Dry' | 'Optimal' | 'Wet';
};

export async function suggestCrop(input: SuggestCropInput): Promise<SuggestCropOutput> {
  const conditions = await getGrowingConditions(input.latitude, input.longitude, 365);
  const suggestion = await generateJson(SuggestionSchema, {
    flow: 'suggest-crop',
    prompt: `You are an agronomist advising a farmer. Recommend the single best crop for this field and one alternative.

Location: latitude ${input.latitude}, longitude ${input.longitude}
Today: ${new Date().toISOString().slice(0, 10)}
Measurements:
${describeConditions(conditions)}
What the farmer says about the climate: ${input.climateDescription}
Current or previous crop: ${input.currentCrop || 'not given'}

${USE_ONLY_GIVEN_DATA} Consider crop rotation. If the farmer's description disagrees with the measurements, trust the measurements and say so.
Write every value in ${languageName(input.language)}.

Format: {"suggestedCrop": "<crop>", "reasoning": "<explanation citing the measurements>", "alternativeCrop": "<crop>"}`,
  });
  return {
    ...suggestion,
    soilTexture: conditions.soilTexture,
    moistureLevel: conditions.moistureLevel,
  };
}
