import type { SummarizeApiResponse, SummarizeSuccessResponse } from '@/types/summary';

export class ClientRequestError extends Error {
  readonly isAborted: boolean;

  constructor(message: string, isAborted = false) {
    super(message);
    this.name = 'ClientRequestError';
    this.isAborted = isAborted;
  }
}

/**
 * Validates URL input lightly on the client before sending to the backend.
 */
export function validateUrlInput(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return 'Please paste or type a webpage URL.';
  }
  if (/\s/.test(trimmed)) {
    return 'URLs cannot contain spaces.';
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
  if (hasScheme && !/^https?:/i.test(trimmed)) {
    return 'Only http:// and https:// URLs are supported.';
  }

  return null;
}

/**
 * Calls POST /api/summarize and normalizes network, timeout, and JSON errors.
 */
export async function requestPageSummary(
  url: string,
  signal?: AbortSignal
): Promise<SummarizeSuccessResponse> {
  let response: Response;

  try {
    response = await fetch('/api/summarize', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ url: url.trim() }),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ClientRequestError('Request cancelled.', true);
    }
    throw new ClientRequestError(
      'Network error while contacting the server. Please check your connection and try again.'
    );
  }

  let data: SummarizeApiResponse | null = null;
  try {
    data = (await response.json()) as SummarizeApiResponse;
  } catch {
    throw new ClientRequestError(
      `Unexpected server response (HTTP ${response.status}). Please try again.`
    );
  }

  if (!response.ok || !data || !data.ok) {
    const message =
      data && !data.ok && data.error?.message
        ? data.error.message
        : `Request failed with status ${response.status}.`;
    throw new ClientRequestError(message);
  }

  return data;
}
