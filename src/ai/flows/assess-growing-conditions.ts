'use server';

import { z } from 'zod';
import { generateJson, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';
import {
  describeConditions,
  getGrowingConditions,
  type GrowingConditions,
} from '@/lib/data/growing-conditions';
import { logger } from '@/lib/logger';

export type AssessGrowingConditionsInput = {
  latitude: number;
  longitude: number;
  cropType: string;
};

export type CropConditions = GrowingConditions & {
  crop: string;
  /** AI comment on the measurements; null when no AI provider answered. */
  comment: string | null;
};

/**
 * Measured conditions for a crop at a place. There is deliberately no yield figure:
 * that needs a model validated against real harvests, which this app does not have.
 */
export async function assessGrowingConditions(
  input: AssessGrowingConditionsInput
): Promise<CropConditions> {
  const conditions = await getGrowingConditions(input.latitude, input.longitude, 180);

  let comment: string | null = null;
  try {
    const answer = await generateJson(z.object({ comment: z.string().min(1) }), {
      flow: 'growing-conditions',
      prompt: `You are an agronomist. In at most four sentences, tell a farmer how these measurements suit growing ${input.cropType}, and what limits it most.

Measurements at latitude ${input.latitude}, longitude ${input.longitude}:
${describeConditions(conditions)}

${USE_ONLY_GIVEN_DATA} Do not give any yield figure.

Format: {"comment": "<text>"}`,
    });
    comment = answer.comment;
  } catch (error: unknown) {
    logger.warn('growing_conditions_comment_failed', { error: String(error) });
  }
  return { ...conditions, crop: input.cropType, comment };
}
