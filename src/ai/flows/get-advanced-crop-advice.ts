'use server';

import { z } from 'zod';
import { generateJson, LONG_ANSWER_TOKENS, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';
import { describeConditions, getGrowingConditions } from '@/lib/data/growing-conditions';
import { getForecast } from '@/lib/data/open-meteo-forecast';
import { languageName } from '@/lib/languages';

export type AdvancedCropAdviceInput = {
  latitude: number;
  longitude: number;
  climateDescription: string;
  crop: string;
  language?: string;
};

const AdvancedCropAdviceSchema = z.object({
  crop: z.string(),
  plantingDensity: z.object({ value: z.coerce.number().positive(), unit: z.string() }),
  pestAndDiseaseRisks: z.array(z.object({ name: z.string(), description: z.string() })),
  fertilizationStrategy: z.array(z.object({ timing: z.string(), recommendation: z.string() })),
  notes: z.string(),
});
export type AdvancedCropAdvice = z.infer<typeof AdvancedCropAdviceSchema>;

export async function getAdvancedCropAdvice(
  input: AdvancedCropAdviceInput
): Promise<AdvancedCropAdvice> {
  const { latitude, longitude } = input;
  const [conditions, forecast] = await Promise.all([
    getGrowingConditions(latitude, longitude, 90),
    getForecast({
      latitude,
      longitude,
      daily: ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum'],
      forecastDays: 7,
    }),
  ]);
  const nextDays = forecast.daily.time
    .map(
      (day, i) =>
        `- ${day}: ${forecast.daily.temperature_2m_min[i] ?? '?'} to ${forecast.daily.temperature_2m_max[i] ?? '?'} C, rain ${forecast.daily.precipitation_sum[i] ?? '?'} mm`
    )
    .join('\n');

  return generateJson(AdvancedCropAdviceSchema, {
    flow: 'crop-advice',
    maxTokens: LONG_ANSWER_TOKENS,
    prompt: `You are an agronomist giving practical advice for growing ${input.crop}.

Location: latitude ${latitude}, longitude ${longitude}
Today: ${new Date().toISOString().slice(0, 10)}
Measurements:
${describeConditions(conditions)}
Forecast for the next 7 days:
${nextDays}
What the farmer says about the climate: ${input.climateDescription}

${USE_ONLY_GIVEN_DATA} Tie the pest risks and fertiliser timing to the temperature, rain and soil above. Planting density is general guidance for the crop.
Write every text value in ${languageName(input.language)}.

Format:
{
  "crop": "<crop>",
  "plantingDensity": {"value": <number>, "unit": "<e.g. seeds/hectare>"},
  "pestAndDiseaseRisks": [{"name": "<pest or disease>", "description": "<risk and how to manage it>"}],
  "fertilizationStrategy": [{"timing": "<when>", "recommendation": "<what to apply>"}],
  "notes": "<summary citing the measurements>"
}`,
  });
}
