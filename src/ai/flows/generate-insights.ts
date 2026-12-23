'use server';

import { z } from 'zod';
import { generateJson } from '@/ai/ai-utils';

export type GenerateDataInsightsInput = {
  metricName: string;
  firstValue: number;
  lastValue: number;
  percentageChange: number;
  numberOfValidPoints: number;
};

const InsightSchema = z.object({ insight: z.string().min(1) });
export type GenerateDataInsightsOutput = z.infer<typeof InsightSchema>;

export async function generateDataInsights(
  input: GenerateDataInsightsInput
): Promise<GenerateDataInsightsOutput> {
  return generateJson(InsightSchema, {
    flow: 'insights',
    prompt: `You are an environmental data analyst. In one plain sentence, say what this satellite metric shows. Do not claim a cause the numbers cannot prove.

Metric: ${input.metricName}
First value: ${input.firstValue}
Last value: ${input.lastValue}
Change: ${input.percentageChange}%
Valid images: ${input.numberOfValidPoints}

Format: {"insight": "<sentence>"}`,
  });
}
