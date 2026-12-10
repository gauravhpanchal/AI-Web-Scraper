export type ErrorCode =
  | 'BAD_REQUEST'
  | 'INVALID_URL'
  | 'BLOCKED_URL'
  | 'FETCH_TIMEOUT'
  | 'FETCH_FAILED'
  | 'UNSUPPORTED_CONTENT'
  | 'EMPTY_CONTENT'
  | 'MISSING_API_KEY'
  | 'AI_AUTH_ERROR'
  | 'AI_RATE_LIMIT'
  | 'AI_TIMEOUT'
  | 'AI_FAILED'
  | 'INTERNAL_ERROR';

export interface ScrapedPage {
  url: string;
  finalUrl: string;
  title: string;
  description: string;
  text: string;
  excerpt: string;
  wordCount: number;
  characterCount: number;
  truncated: boolean;
}

export interface SummaryResult {
  summary: string;
  keyPoints: string[];
  readingTimeMinutes: number;
}

export interface SummarizeSuccessResponse {
  ok: true;
  page: Omit<ScrapedPage, 'text'>;
  summary: SummaryResult;
  model: string;
}

export interface SummarizeErrorResponse {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
  };
}

export type SummarizeApiResponse = SummarizeSuccessResponse | SummarizeErrorResponse;
