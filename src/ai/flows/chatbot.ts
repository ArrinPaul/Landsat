'use server';

/**
 * @fileOverview A chatbot flow to assist users of the Earth Insights Dashboard.
 *
 * - chatbot - A function that handles the chatbot conversation.
 * - ChatbotInput - The input type for the chatbot function.
 * - ChatbotOutput - The return type for the chatbot function.
 */

import { z } from 'genkit';
import { ChatMessageSchema } from '@/lib/types';
import { generateAudio } from '@/ai/flows/text-to-speech';
import { generateText } from '@/ai/ai-utils';
import { logger } from '@/lib/logger';
import { redactSensitive } from '@/lib/security';

const ChatbotInputSchema = z.object({
  messages: z.array(ChatMessageSchema),
  latitude: z.number().optional().describe('The current latitude from the dashboard for context.'),
  longitude: z
    .number()
    .optional()
    .describe('The current longitude from the dashboard for context.'),
});
export type ChatbotInput = z.infer<typeof ChatbotInputSchema>;

const ChatbotOutputSchema = z.object({
  response: z.string().describe("The chatbot's response to the user."),
  audioDataUri: z
    .string()
    .optional()
    .describe('The generated audio for the response, as a data URI in WAV format.'),
});
export type ChatbotOutput = z.infer<typeof ChatbotOutputSchema>;

function buildPrompt({ messages, latitude, longitude }: ChatbotInput): string {
  const place =
    latitude !== undefined && longitude !== undefined
      ? `The user is looking at latitude ${latitude}, longitude ${longitude}.\n`
      : '';
  return `You are Stark, the friendly guide of the Earth Insights Dashboard. You are curious and encouraging.
You can explain NDVI, NDWI, NDBI and how to use the dashboard, and answer general questions.
You cannot see live measurements or the user's results. If asked for current values at a place, say which dashboard tool shows them and never make up numbers.
Keep answers short and clear. Reply with plain text only.
${place}
Conversation:
${messages.map((message) => `${message.role}: ${message.content}`).join('\n')}
model:`;
}

export async function chatbot(input: ChatbotInput): Promise<ChatbotOutput> {
  try {
    // Use the fallback mechanism for better resilience
    const textResponse = await generateText({ flow: 'chatbot', prompt: buildPrompt(input) });

    if (!textResponse) {
      throw new Error('The AI model did not return a response.');
    }

    // Generate audio for the response (non-blocking, with fallback)
    let audioDataUri: string | undefined;
    try {
      audioDataUri = await generateAudio(textResponse);
    } catch (audioError) {
      logger.warn('chatbot_audio_generation_failed', {
        scope: 'ai.flows.chatbot',
        error: redactSensitive(
          audioError instanceof Error ? audioError.message : String(audioError)
        ),
      });
      // Continue without audio - it's optional
    }

    return {
      response: textResponse,
      audioDataUri,
    };
  } catch (error: any) {
    logger.error('chatbot_flow_failed', {
      scope: 'ai.flows.chatbot',
      error: redactSensitive(error?.message || String(error)),
    });

    // Provide a helpful fallback response
    const errorMessage = error?.message || 'Unknown error';
    if (
      errorMessage.includes('quota') ||
      errorMessage.includes('rate limit') ||
      errorMessage.includes('429')
    ) {
      return {
        response: "I'm currently experiencing high demand. Please try again in a moment. 🙏",
        audioDataUri: undefined,
      };
    }

    throw error;
  }
}
