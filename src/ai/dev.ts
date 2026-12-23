import { runStartupChecks } from '@/ai/startup-checks';
runStartupChecks();

import '@/ai/flows/generate-report-summary.ts';
import '@/ai/flows/generate-insights.ts';
import '@/ai/flows/predict-satellite-pass.ts';
import '@/ai/flows/get-weather-report.ts';
import '@/ai/flows/chatbot.ts';
import '@/ai/flows/plan-crops.ts';
import '@/ai/flows/schedule-irrigation.ts';
import '@/ai/flows/text-to-speech.ts';
import '@/ai/flows/compute-metrics.ts';
import '@/ai/flows/predict-soil-moisture.ts';
import '@/ai/flows/assess-growing-conditions.ts';
import '@/ai/flows/suggest-crop.ts';
import '@/ai/flows/run-scenario-analysis.ts';
import '@/ai/flows/analyze-drought-flood-risk.ts';
import '@/ai/flows/get-advanced-crop-advice.ts';
