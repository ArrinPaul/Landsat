'use server';

import { z } from 'zod';
import { generateJson, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';

type MetricSummary = {
  name: string;
  value: number | null;
  change: number | null;
  trend: 'increasing' | 'decreasing' | 'stable' | 'unknown';
};

export type AnalyzeChangeInput = {
  location: { latitude: number; longitude: number };
  dateRange: { start: string; end: string };
  metrics: MetricSummary[];
};

const AnalyzeChangeOutputSchema = z.object({
  classification: z.enum(['Normal', 'Transitional', 'Concerning', 'Critical']),
  explanation: z.string().min(1),
  recommendedAction: z.string().min(1),
});
export type AnalyzeChangeOutput = z.infer<typeof AnalyzeChangeOutputSchema>;

const show = (value: number | null) => value?.toFixed(2) ?? 'unavailable';

export async function analyzeChange(input: AnalyzeChangeInput): Promise<AnalyzeChangeOutput> {
  const { location, dateRange, metrics } = input;
  const lines = metrics.map(
    (m) => `- ${m.name}: latest ${show(m.value)}, change ${show(m.change)}, trend ${m.trend}`
  );
  return generateJson(AnalyzeChangeOutputSchema, {
    flow: 'analyze-change',
    maxTokens: 3072,
    prompt: `You are an environmental analyst. Explain what changed at this location, using satellite indices that range from -1 to 1.

Location: latitude ${location.latitude}, longitude ${location.longitude}
Period: ${dateRange.start} to ${dateRange.end}
Measurements (first image compared with last image):
${lines.join('\n')}

Meaning: NDVI is green vegetation, NDWI is surface water, NDBI is built-up land, NBR drops after fire.
${USE_ONLY_GIVEN_DATA} No long-term average is available, so do not compare with one. Take the season at this latitude into account.

Classify as:
- Normal: seasonal cycle, harvest or small variation.
- Transitional: gradual change, early stress or recovery.
- Concerning: a large decline the season does not explain, or vegetation falling while built-up land rises.
- Critical: abrupt land conversion, fire or disaster.

Format: {"classification": "<Normal|Transitional|Concerning|Critical>", "explanation": "<two to four sentences citing the values>", "recommendedAction": "<one action>"}`,
  });
}
