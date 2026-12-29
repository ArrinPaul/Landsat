'use server';

import { generateText, LONG_ANSWER_TOKENS, USE_ONLY_GIVEN_DATA } from '@/ai/ai-utils';

export type ReportSummaryInput = { metricsData: string; location: string; dateRange: string };
export type ReportSummaryOutput = { summaryReport: string };

export async function generateReportSummary(
  input: ReportSummaryInput
): Promise<ReportSummaryOutput> {
  const summaryReport = await generateText({
    flow: 'report-summary',
    maxTokens: LONG_ANSWER_TOKENS,
    prompt: `You are an environmental data analyst. Write a clear, objective report in Markdown.

Location: ${input.location}
Period: ${input.dateRange}
Measurements as JSON (null means unavailable):
${input.metricsData}

${USE_ONLY_GIVEN_DATA}

Sections:
1. Executive Summary: two or three sentences.
2. Key Findings: the largest changes, with their values.
3. Detailed Analysis: indices, then land cover.
4. Implications and Recommendations: mark anything uncertain as such.

Reply with the report only.`,
  });
  return { summaryReport };
}
