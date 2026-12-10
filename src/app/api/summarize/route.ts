import { NextRequest, NextResponse } from 'next/server';
import { AppError, isAppError } from '@/lib/errors';
import { summarizePageContent } from '@/lib/gemini';
import { scrapeWebpage } from '@/lib/scraper';
import { validateAndNormalizeUrl } from '@/lib/url-validator';
import type { SummarizeErrorResponse, SummarizeSuccessResponse } from '@/types/summary';

export const maxDuration = 60;

function errorResponse(error: AppError): NextResponse<SummarizeErrorResponse> {
  return NextResponse.json(
    {
      ok: false,
      error: {
        code: error.code,
        message: error.message,
      },
    },
    { status: error.statusCode }
  );
}

/**
 * POST /api/summarize
 * Body: { url: string }
 * Scrapes the target webpage's readable HTML text and summarizes it via Gemini.
 */
export async function POST(request: NextRequest) {
  try {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError('BAD_REQUEST', 'Request body must be valid JSON.', 400);
    }

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new AppError(
        'BAD_REQUEST',
        'Request body must be a JSON object with a "url" field.',
        400
      );
    }

    const rawUrl = (body as { url?: unknown }).url;
    const validatedUrl = validateAndNormalizeUrl(rawUrl);
    const scrapedPage = await scrapeWebpage(validatedUrl);
    const { summary, model } = await summarizePageContent(scrapedPage);

    const { text: _omittedFullText, ...pageMetadata } = scrapedPage;
    void _omittedFullText;

    const payload: SummarizeSuccessResponse = {
      ok: true,
      page: pageMetadata,
      summary,
      model,
    };

    return NextResponse.json(payload, { status: 200 });
  } catch (error) {
    if (isAppError(error)) {
      return errorResponse(error);
    }

    console.error('[api/summarize] Unexpected error:', error);
    return errorResponse(
      new AppError(
        'INTERNAL_ERROR',
        'An unexpected server error occurred. Please try again.',
        500
      )
    );
  }
}
