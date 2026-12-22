'use server';

import { generateDataInsights } from '@/ai/flows/generate-insights';
import { generateReportSummary } from '@/ai/flows/generate-report-summary';
import { suggestCoordinates } from '@/ai/flows/suggest-coordinates';
import { predictSatellitePass } from '@/ai/flows/predict-satellite-pass';
import { getWeatherReport } from '@/ai/flows/get-weather-report';
import { chatbot } from '@/ai/flows/chatbot';
import { planCrops } from '@/ai/flows/plan-crops';
import { scheduleIrrigation } from '@/ai/flows/schedule-irrigation';
import { textToSpeech } from '@/ai/flows/text-to-speech';
import {
  startMetricsComputation,
  getMetricsResult,
  type ComputeMetricsInput,
  type JobResultOutput,
  type StartComputationOutput,
} from '@/ai/flows/compute-metrics';
import { predictSoilMoisture } from '@/ai/flows/predict-soil-moisture';
import { predictCropYield } from '@/ai/flows/predict-crop-yield';
import {
  suggestCrop,
  type SuggestCropInput,
  type SuggestCropOutput,
} from '@/ai/flows/suggest-crop';
import { analyzeDroughtAndFloodRisk } from '@/ai/flows/analyze-drought-flood-risk';
import {
  getAdvancedCropAdvice,
  type AdvancedCropAdviceInput,
} from '@/ai/flows/get-advanced-crop-advice';
import { generateTimelapseVideo } from '@/ai/flows/generate-timelapse-video';
import { runScenarioAnalysis } from '@/ai/tools/run-scenario-analysis';
import { geocodePlace, type GeocodeResult } from '@/services/nominatim';
import { logger } from '@/lib/logger';
import { redactSensitive, sanitizePromptPayload } from '@/lib/security';
import { getAuthContext, type AuthContext } from '@/lib/auth';
import { createRequestId, withTraceContext } from '@/lib/trace';
import {
  appendUserHistory,
  getUserPreferences,
  listUserHistory,
  saveUserPreferences,
  type UserPreferences,
} from '@/lib/user-store';
import {
  AdvancedCropAdviceActionSchema,
  ChatbotInputActionSchema,
  ComputeMetricsInputActionSchema,
  CoordinatesSchema,
  GenerateInsightActionSchema,
  GenerateReportActionSchema,
  GeocodeActionSchema,
  PredictCropYieldActionSchema,
  ScenarioAnalysisActionSchema,
  SuggestCoordinatesActionSchema,
  SuggestCropActionSchema,
  TextToSpeechActionSchema,
  TimelapseVideoActionSchema,
} from '@/lib/action-schemas';
import { z, type ZodTypeAny } from 'zod';

import type {
  AdvancedCropAdvice,
  DroughtFloodRisk,
  GenerateTimelapseVideoInput,
  GenerateTimelapseVideoOutput,
  ScenarioAnalysis,
} from '@/lib/types';
import type { ChatbotInput, ChatbotOutput } from '@/ai/flows/chatbot';
import type { GenerateDataInsightsInput } from '@/ai/flows/generate-insights';

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.cause) {
      return getErrorMessage(error.cause);
    }
    return redactSensitive(error.message || 'An unknown error occurred.');
  }
  return redactSensitive(String(error));
};

import { withinRateLimit } from '@/lib/rate-limit';

function normalizeConfidenceValue(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  if (value > 1 && value <= 100) {
    return Math.min(Math.max(value / 100, 0), 1);
  }
  return Math.min(Math.max(value, 0), 1);
}

function normalizeConfidenceScale<T>(data: T): T {
  if (Array.isArray(data)) {
    return data.map((item) => normalizeConfidenceScale(item)) as T;
  }

  if (data && typeof data === 'object') {
    const normalizedEntries = Object.entries(data as Record<string, unknown>).map(
      ([key, value]) => {
        const lowerKey = key.toLowerCase();
        if (typeof value === 'number' && lowerKey.includes('confidence')) {
          return [key, normalizeConfidenceValue(value)];
        }

        return [key, normalizeConfidenceScale(value)];
      }
    );

    return Object.fromEntries(normalizedEntries) as T;
  }

  return data;
}

const SIGN_IN_MESSAGE = 'Please sign in to use this feature.';
const RATE_LIMIT_MESSAGE =
  'Too Many Requests: You have exceeded the rate limit. Please try again in a moment.';

const isSignedIn = (auth: AuthContext) => auth.userId !== 'anonymous';

const describeInvalidInput = (error: z.ZodError): string => {
  const issue = error.issues[0];
  const field = issue?.path.join('.');
  return `Please check your input${field ? ` (${field})` : ''}: ${issue?.message ?? 'invalid value'}`;
};

type ActionOptions = {
  /** Only the public landing-page chat. Everything else needs an account. */
  allowAnonymous?: boolean;
  maxPerMinute?: number;
};

/**
 * Runs one server action: validates input, requires a session, applies the shared
 * rate limit and retries. Always returns an error message instead of throwing, so
 * the page can show it. `name` is explicit because production builds rename functions.
 */
async function handleAction<S extends ZodTypeAny, U>(
  name: string,
  action: (input: z.output<S>) => Promise<U>,
  schema: S,
  input: unknown,
  { allowAnonymous = false, maxPerMinute = 15 }: ActionOptions = {}
): Promise<{ data: U | null; error: string | null }> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { data: null, error: describeInvalidInput(parsed.error) };
  }
  const auth = await getAuthContext();
  if (!allowAnonymous && !isSignedIn(auth)) {
    return { data: null, error: SIGN_IN_MESSAGE };
  }
  const safeInput: z.output<S> = sanitizePromptPayload(parsed.data);
  const requestId = createRequestId();

  return withTraceContext(
    { requestId, userId: auth.userId, ip: auth.ip, route: `action:${name}` },
    async () => {
      const caller = isSignedIn(auth) ? auth.userId : `ip:${auth.ip}`;
      if (!(await withinRateLimit(`action:${name}:${caller}`, maxPerMinute, 60))) {
        logger.warn('rate_limited', {
          scope: 'lib.actions',
          message: RATE_LIMIT_MESSAGE,
          action: name,
        });
        return { data: null, error: RATE_LIMIT_MESSAGE };
      }

      // Explicitly check for any available credentials to enable AI features.
      const hasAnyAIKey = !!(
        process.env.GEMINI_API_KEY ||
        process.env.GOOGLE_GENAI_API_KEY ||
        process.env.GROQ_API_KEY ||
        process.env.HUGGINGFACE_API_KEY
      );

      if (!hasAnyAIKey && !process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON) {
        const errorMessage =
          'All AI and Satellite services are disabled. No valid API keys (Gemini, Groq, HF) or Earth Engine credentials found in environment. Please check your configuration.';
        logger.error('missing_credentials', { scope: 'lib.actions', message: errorMessage });
        return { data: null, error: errorMessage };
      }

      const maxRetries = 3;
      let attempt = 0;
      while (attempt < maxRetries) {
        try {
          const result = await action(safeInput);
          return { data: normalizeConfidenceScale(result), error: null };
        } catch (error) {
          logger.error('action_failed_attempt', {
            scope: 'lib.actions',
            action: name,
            attempt: attempt + 1,
            error: getErrorMessage(error),
          });
          const errorMessage = getErrorMessage(error);

          if (errorMessage.includes('403')) {
            return {
              data: null,
              error: `Authentication Error (403): The request was forbidden. This may be due to missing IAM permissions. Please ensure your API key or service account has the 'Vertex AI User' or 'Generative Language AI User' role.`,
            };
          }
          if (errorMessage.includes('400')) {
            return {
              data: null,
              error: `Bad Request (400): The AI model rejected the request, likely due to an invalid input format. Details: ${errorMessage}`,
            };
          }
          if (errorMessage.includes('PGRST')) {
            return {
              data: null,
              error: `Database Error: Supabase encountered an error. Details: ${errorMessage}`,
            };
          }

          attempt++;
          if (attempt >= maxRetries) {
            return {
              data: null,
              error: `Failed to fetch from AI model after ${maxRetries} attempts. Reason: ${errorMessage}`,
            };
          }

          // Exponential backoff: 1s, 2s, 4s
          const delay = Math.pow(2, attempt - 1) * 1000;
          logger.info('action_retry_backoff', {
            scope: 'lib.actions',
            delaySeconds: delay / 1000,
            action: name,
          });
          await new Promise((res) => setTimeout(res, delay));
        }
      }
      return { data: null, error: 'An unexpected error occurred after multiple retries.' };
    }
  );
}

export async function startMetricsComputationAction(
  input: ComputeMetricsInput
): Promise<{ data: StartComputationOutput | null; error: string | null }> {
  return handleAction(
    'startMetricsComputation',
    startMetricsComputation,
    ComputeMetricsInputActionSchema,
    input
  );
}

export async function getMetricsResultAction(
  jobId: string,
  _latitude: number,
  _longitude: number,
  _locationDescription: string,
  _dateRangeFrom: string,
  _dateRangeTo: string
): Promise<{ data: JobResultOutput | null; error: string | null }> {
  return handleAction('getMetricsResult', getMetricsResult, z.string().min(1).max(100), jobId, {
    // The page polls this; it costs one database read, not an AI call.
    maxPerMinute: 120,
  });
}

export async function suggestCoordinatesAction(locationDescription: string) {
  return handleAction('suggestCoordinates', suggestCoordinates, SuggestCoordinatesActionSchema, {
    locationDescription,
  });
}

// Deliberately bypasses handleAction: geocoding is a plain OpenStreetMap lookup that needs no
// AI/Earth Engine credentials, so it shouldn't be blocked by handleAction's "no API keys
// configured" gate. Still rate-limited per-user/IP like every other action.
export async function geocodeCityAction(
  query: string
): Promise<{ data: GeocodeResult[] | null; error: string | null }> {
  const parsed = GeocodeActionSchema.safeParse({ query });
  if (!parsed.success) return { data: null, error: describeInvalidInput(parsed.error) };
  const auth = await getAuthContext();
  if (!isSignedIn(auth)) return { data: null, error: SIGN_IN_MESSAGE };
  const requestId = createRequestId();

  return withTraceContext(
    { requestId, userId: auth.userId, ip: auth.ip, route: 'action:geocodeCityAction' },
    async () => {
      if (!(await withinRateLimit(`action:geocodePlace:${auth.userId}`, 15, 60))) {
        return { data: null, error: RATE_LIMIT_MESSAGE };
      }
      try {
        const results = await geocodePlace(parsed.data.query);
        return { data: results, error: null };
      } catch (error) {
        logger.error('geocode_action_failed', {
          scope: 'lib.actions',
          error: getErrorMessage(error),
        });
        return { data: null, error: getErrorMessage(error) };
      }
    }
  );
}

export async function generateInsightAction(input: GenerateDataInsightsInput) {
  return handleAction(
    'generateDataInsights',
    generateDataInsights,
    GenerateInsightActionSchema,
    input
  );
}

export async function generateReportAction(
  metricsData: string,
  location: string,
  dateRange: string
) {
  return handleAction('generateReportSummary', generateReportSummary, GenerateReportActionSchema, {
    metricsData,
    location,
    dateRange,
  });
}

export async function predictSatellitePassAction(input: { latitude: number; longitude: number }) {
  return handleAction('predictSatellitePass', predictSatellitePass, CoordinatesSchema, input);
}

export async function getWeatherReportAction(input: { latitude: number; longitude: number }) {
  return handleAction('getWeatherReport', getWeatherReport, CoordinatesSchema, input);
}

export async function chatbotAction(
  input: ChatbotInput
): Promise<{ data: ChatbotOutput | null; error: string | null }> {
  return handleAction('chatbot', chatbot, ChatbotInputActionSchema, input, {
    allowAnonymous: true,
  });
}

export async function planCropsAction(input: { latitude: number; longitude: number }) {
  return handleAction('planCrops', planCrops, CoordinatesSchema, input);
}

export async function scheduleIrrigationAction(input: { latitude: number; longitude: number }) {
  return handleAction('scheduleIrrigation', scheduleIrrigation, CoordinatesSchema, input);
}

export async function textToSpeechAction(text: string) {
  return handleAction('textToSpeech', textToSpeech, TextToSpeechActionSchema, { text });
}

export async function predictSoilMoistureAction(input: { latitude: number; longitude: number }) {
  return handleAction('predictSoilMoisture', predictSoilMoisture, CoordinatesSchema, input);
}

export async function predictCropYieldAction(input: {
  latitude: number;
  longitude: number;
  cropType?: string;
}) {
  return handleAction('predictCropYield', predictCropYield, PredictCropYieldActionSchema, input);
}

export async function suggestCropAction(
  input: SuggestCropInput
): Promise<{ data: SuggestCropOutput | null; error: string | null }> {
  return handleAction('suggestCrop', suggestCrop, SuggestCropActionSchema, input);
}

export async function getAdvancedCropAdviceAction(
  input: AdvancedCropAdviceInput
): Promise<{ data: AdvancedCropAdvice | null; error: string | null }> {
  return handleAction(
    'getAdvancedCropAdvice',
    getAdvancedCropAdvice,
    AdvancedCropAdviceActionSchema,
    input
  );
}

export async function generateTimelapseVideoAction(
  input: GenerateTimelapseVideoInput
): Promise<{ data: GenerateTimelapseVideoOutput | null; error: string | null }> {
  return handleAction(
    'generateTimelapseVideo',
    generateTimelapseVideo,
    TimelapseVideoActionSchema,
    input
  );
}

export async function runScenarioAnalysisAction(input: {
  latitude: number;
  longitude: number;
  scenarioDescription: string;
}): Promise<{ data: ScenarioAnalysis | null; error: string | null }> {
  return handleAction(
    'runScenarioAnalysis',
    runScenarioAnalysis,
    ScenarioAnalysisActionSchema,
    input
  );
}

export async function analyzeDroughtAndFloodRiskAction(input: {
  latitude: number;
  longitude: number;
}): Promise<{ data: DroughtFloodRisk | null; error: string | null }> {
  return handleAction(
    'analyzeDroughtAndFloodRisk',
    analyzeDroughtAndFloodRisk,
    CoordinatesSchema,
    input
  );
}

export async function saveUserPreferencesAction(
  preferences: UserPreferences
): Promise<{ data: boolean; error: string | null }> {
  try {
    const auth = await getAuthContext();
    // Signed-out visitors share one id, so their data stays in their own browser.
    if (!isSignedIn(auth)) return { data: false, error: null };
    await saveUserPreferences(auth.userId, preferences);
    return { data: true, error: null };
  } catch (error) {
    return { data: false, error: getErrorMessage(error) };
  }
}

export async function getUserPreferencesAction(): Promise<{
  data: UserPreferences | null;
  error: string | null;
}> {
  try {
    const auth = await getAuthContext();
    if (!isSignedIn(auth)) return { data: null, error: null };
    const data = await getUserPreferences(auth.userId);
    return { data, error: null };
  } catch (error) {
    return { data: null, error: getErrorMessage(error) };
  }
}

export async function appendUserHistoryAction(
  kind: 'dashboard' | 'chat',
  payload: Record<string, unknown>
): Promise<{ data: boolean; error: string | null }> {
  try {
    const auth = await getAuthContext();
    if (!isSignedIn(auth)) return { data: false, error: null };
    await appendUserHistory(auth.userId, {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      createdAt: new Date().toISOString(),
      kind,
      payload,
    });
    return { data: true, error: null };
  } catch (error) {
    return { data: false, error: getErrorMessage(error) };
  }
}

export async function listUserHistoryAction(
  limit = 20
): Promise<{ data: Awaited<ReturnType<typeof listUserHistory>> | null; error: string | null }> {
  try {
    const auth = await getAuthContext();
    if (!isSignedIn(auth)) return { data: [], error: null };
    const data = await listUserHistory(auth.userId, z.number().int().min(1).max(100).parse(limit));
    return { data, error: null };
  } catch (error) {
    return { data: null, error: getErrorMessage(error) };
  }
}
