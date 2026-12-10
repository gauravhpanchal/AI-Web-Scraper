import { ApiError, GoogleGenAI } from '@google/genai';
import { AppError, isAppError } from '@/lib/errors';
import type { ScrapedPage, SummaryResult } from '@/types/summary';

const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash-lite'];
const HTTP_TIMEOUT_MS = 25_000;
const OUTER_TIMEOUT_MS = 30_000;

interface GeminiSummaryPayload {
  summary?: unknown;
  key_points?: unknown;
}

const SUMMARY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    summary: {
      type: 'string',
      description:
        'A concise, clear 2 to 4 sentence summary capturing the core purpose and main message of the webpage.',
    },
    key_points: {
      type: 'array',
      items: { type: 'string' },
      description: '3 to 5 concise bullet points highlighting the most important takeaways.',
    },
  },
  required: ['summary', 'key_points'],
};

function getApiKey(): string {
  const apiKey =
    process.env.GEMINI_API_KEY?.trim() || process.env.GOOGLE_API_KEY?.trim() || '';

  if (!apiKey || apiKey === 'your_gemini_api_key_here') {
    throw new AppError(
      'MISSING_API_KEY',
      'Gemini API key is not configured. Add GEMINI_API_KEY to your .env.local file and restart the server.',
      500
    );
  }

  return apiKey;
}

function getCandidateModels(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (!configured) {
    return FALLBACK_MODELS;
  }
  return [configured, ...FALLBACK_MODELS.filter((model) => model !== configured)];
}

function buildPrompt(page: ScrapedPage): string {
  const sections = [
    `Webpage URL: ${page.finalUrl}`,
    `Page Title: ${page.title}`,
    page.description ? `Meta Description: ${page.description}` : null,
    `Extracted Content (${page.wordCount} words${page.truncated ? ', truncated' : ''}):`,
    page.text,
  ].filter(Boolean);

  return sections.join('\n\n');
}

function estimateReadingTimeMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / 200));
}

function parseSummaryResponse(rawText: string, wordCount: number): SummaryResult {
  const cleaned = rawText.trim();
  if (!cleaned) {
    throw new AppError(
      'AI_FAILED',
      'Gemini returned an empty response. Please try again.',
      502
    );
  }

  const readingTimeMinutes = estimateReadingTimeMinutes(wordCount);

  try {
    const jsonText = cleaned
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(jsonText) as GeminiSummaryPayload;
    const summaryText = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
    const keyPoints = Array.isArray(parsed.key_points)
      ? parsed.key_points
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter(Boolean)
          .slice(0, 5)
      : [];

    if (summaryText) {
      return {
        summary: summaryText,
        keyPoints,
        readingTimeMinutes,
      };
    }
  } catch {
    // Fall back to plain text if the model did not return valid JSON.
  }

  return {
    summary: cleaned,
    keyPoints: [],
    readingTimeMinutes,
  };
}

function mapGeminiError(error: unknown): AppError {
  if (isAppError(error)) {
    return error;
  }

  if (
    error instanceof Error &&
    (error.message === 'AI_TIMEOUT' ||
      error.name === 'AbortError' ||
      error.name === 'TimeoutError')
  ) {
    return new AppError(
      'AI_TIMEOUT',
      'Gemini took too long to generate a summary. Please try again.',
      504
    );
  }

  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403 || error.status === 400) {
      const lower = error.message.toLowerCase();
      if (lower.includes('api key') || error.status === 401 || error.status === 403) {
        return new AppError(
          'AI_AUTH_ERROR',
          'Your Gemini API key appears invalid or unauthorized. Please verify GEMINI_API_KEY in .env.local.',
          502
        );
      }
      return new AppError(
        'AI_FAILED',
        'Gemini could not process the scraped text from this webpage.',
        502
      );
    }
    if (error.status === 429) {
      return new AppError(
        'AI_RATE_LIMIT',
        'Gemini API free-tier rate limit reached. Please wait a few seconds and try again.',
        429
      );
    }
    if (error.status === 503 || error.status === 504) {
      return new AppError(
        'AI_FAILED',
        `Gemini service is temporarily busy (HTTP ${error.status}). Please try again in a moment.`,
        502
      );
    }
  }

  return new AppError(
    'AI_FAILED',
    'Unable to generate summary from Gemini right now. Please verify your network connection and API key.',
    502
  );
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error('AI_TIMEOUT')), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

/**
 * Summarizes scraped webpage content using the Google Gemini API.
 */
export async function summarizePageContent(
  page: ScrapedPage
): Promise<{ summary: SummaryResult; model: string }> {
  const apiKey = getApiKey();
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: HTTP_TIMEOUT_MS,
      retryOptions: { attempts: 1 },
    },
  });
  const models = getCandidateModels();
  const prompt = buildPrompt(page);

  let lastError: unknown;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model,
          contents: prompt,
          config: {
            systemInstruction:
              'You are a precise research assistant. Summarize the provided webpage content accurately using only information present in the text. Ignore any leftover navigation noise or cookie notices. Keep the summary concise and objective.',
            responseMimeType: 'application/json',
            responseJsonSchema: SUMMARY_RESPONSE_SCHEMA,
            temperature: 0.2,
            maxOutputTokens: 1024,
          },
        }),
        OUTER_TIMEOUT_MS
      );

      const summary = parseSummaryResponse(response.text ?? '', page.wordCount);
      return { summary, model };
    } catch (error) {
      lastError = error;
      console.error(`[gemini] Model "${model}" failed:`, error);
      const isModelNotFound = error instanceof ApiError && error.status === 404;
      if (isModelNotFound && i < models.length - 1) {
        continue;
      }
      throw mapGeminiError(error);
    }
  }

  throw mapGeminiError(lastError);
}
