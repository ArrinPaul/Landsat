/**
 * @fileOverview Sends one prompt to the first AI provider that answers:
 * Groq, then Gemini, then HuggingFace.
 *
 * Every provider gets exactly the same text. Prompts used to be written twice, and
 * the copy sent to Groq left out the measured data, so its answers were guesses.
 */
import type { ZodTypeAny, z } from 'zod';
import { ai, generateWithGeminiFallback } from '@/ai/genkit';
import { AIProvider, generateWithFallback } from '@/ai/providers';
import { logger } from '@/lib/logger';
import { logSystemMetric } from '@/lib/metrics';
import { redactSensitive } from '@/lib/security';

/** Long, multi-part answers get cut off mid-JSON at the 2048-token default. */
export const LONG_ANSWER_TOKENS = 4096;

type GenerateOptions = {
  /** Names the feature in logs and metrics. */
  flow: string;
  prompt: string;
  maxTokens?: number;
};

export async function generateText({ flow, prompt, maxTokens }: GenerateOptions): Promise<string> {
  const viaProvider = (provider: AIProvider) => async () =>
    (await generateWithFallback({ prompt, providers: [provider], config: { maxTokens } })).text;
  const attempts: [string, () => Promise<string>][] = [
    ['groq', viaProvider(AIProvider.GROQ)],
    [
      'gemini',
      async () =>
        (await generateWithGeminiFallback((model) => ai.generate({ model, prompt }))).text,
    ],
    ['huggingface', viaProvider(AIProvider.HUGGINGFACE)],
  ];

  let lastError: unknown;
  for (const [provider, run] of attempts) {
    let failure: string | undefined;
    try {
      const text = await run();
      if (text) {
        // Groq already records its own calls, with token counts.
        if (provider !== 'groq') {
          void logSystemMetric({ metric_type: 'ai_generation', provider, metadata: { flow } });
        }
        return text;
      }
      failure = 'empty answer';
    } catch (error: unknown) {
      lastError = error;
      failure = error instanceof Error ? error.message : String(error);
    }
    logger.warn('ai_provider_failed', { flow, provider, error: redactSensitive(failure) });
    if (provider !== 'groq') {
      void logSystemMetric({
        metric_type: 'ai_generation',
        provider,
        is_success: false,
        error_message: failure,
        metadata: { flow },
      });
    }
  }
  throw new Error('The AI service is unavailable right now. Please try again in a moment.', {
    cause: lastError,
  });
}

export function parseAiJson<S extends ZodTypeAny>(text: string, schema: S): z.output<S> {
  const json = text.match(/\{[\s\S]*\}/)?.[0];
  try {
    return schema.parse(JSON.parse(json ?? ''));
  } catch {
    logger.error('ai_json_parse_failed', { error: redactSensitive(text) });
    throw new Error('The AI returned an unusable answer. Please try again.');
  }
}

/** Like generateText, for a prompt that asks for JSON of the given shape. */
export async function generateJson<S extends ZodTypeAny>(
  schema: S,
  options: GenerateOptions
): Promise<z.output<S>> {
  const prompt = `${options.prompt.trim()}\n\nReply with the JSON object only: no other text and no code fences.`;
  return parseAiJson(await generateText({ ...options, prompt }), schema);
}

/** Shared rule for prompts that contain measurements. */
export const USE_ONLY_GIVEN_DATA =
  'Use only the measurements given above. Never invent or estimate a measurement; if one is marked unavailable, say so.';
