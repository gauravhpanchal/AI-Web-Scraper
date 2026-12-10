import * as cheerio from 'cheerio';
import { AppError, isAppError } from '@/lib/errors';
import { assertPublicHost, validateAndNormalizeUrl } from '@/lib/url-validator';
import type { ScrapedPage } from '@/types/summary';

const FETCH_TIMEOUT_MS = 12_000;
const MAX_REDIRECTS = 5;
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap to protect memory
const MAX_EXTRACTED_CHARS = 15_000;
const MIN_CONTENT_CHARS = 40;
const EXCERPT_CHARS = 360;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const NOISE_SELECTORS = [
  'script',
  'style',
  'noscript',
  'iframe',
  'svg',
  'canvas',
  'video',
  'audio',
  'img',
  'picture',
  'source',
  'template',
  'form',
  'button',
  'input',
  'select',
  'textarea',
  '[hidden]',
  '[aria-hidden="true"]',
].join(', ');

const BOILERPLATE_SELECTORS = [
  'nav',
  'footer',
  'aside',
  'header',
  '[role="navigation"]',
  '[role="banner"]',
  '[role="contentinfo"]',
].join(', ');

function normalizeText(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Deduplicate adjacent identical lines (common in nav menus/breadcrumbs)
  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped[deduped.length - 1] !== line) {
      deduped.push(line);
    }
  }

  return deduped.join('\n').trim();
}

function truncateCleanly(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }

  const slice = text.slice(0, maxChars);
  const lastSpace = slice.lastIndexOf(' ');
  const cutoff = lastSpace > maxChars * 0.8 ? lastSpace : maxChars;
  return {
    text: `${slice.slice(0, cutoff).trim()}…`,
    truncated: true,
  };
}

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function mapHttpStatusError(status: number): AppError {
  if (status === 401 || status === 403) {
    return new AppError(
      'FETCH_FAILED',
      `Access was denied by the website (HTTP ${status}). Some sites block automated requests or require login.`,
      422
    );
  }
  if (status === 404 || status === 410) {
    return new AppError(
      'FETCH_FAILED',
      `Webpage not found (HTTP ${status}). Please check that the URL exists.`,
      422
    );
  }
  if (status === 429) {
    return new AppError(
      'FETCH_FAILED',
      'The target website is rate-limiting requests right now (HTTP 429). Please try again in a moment.',
      422
    );
  }
  if (status >= 500) {
    return new AppError(
      'FETCH_FAILED',
      `The target website returned a server error (HTTP ${status}).`,
      502
    );
  }
  return new AppError(
    'FETCH_FAILED',
    `Unable to retrieve the webpage (HTTP ${status}).`,
    422
  );
}

/**
 * Reads a fetch Response body up to `maxBytes` so unexpectedly huge responses
 * cannot exhaust memory.
 */
async function readResponseTextSafely(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    return '';
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      const remaining = maxBytes - totalBytes;
      if (value.byteLength >= remaining) {
        chunks.push(value.subarray(0, remaining));
        await reader.cancel().catch(() => undefined);
        break;
      }

      chunks.push(value);
      totalBytes += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(chunks.reduce((acc, chunk) => acc + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

/**
 * Fetches a target URL while validating every redirect hop against SSRF rules.
 */
async function fetchWithSafeRedirects(
  initialUrl: URL,
  signal: AbortSignal
): Promise<{ response: Response; finalUrl: string }> {
  let currentUrl = initialUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(currentUrl);

    const response = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; AIWebScraperBot/1.0; +https://github.com/)',
        Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    if (!REDIRECT_STATUSES.has(response.status)) {
      return { response, finalUrl: currentUrl.toString() };
    }

    const location = response.headers.get('location');
    await response.body?.cancel().catch(() => undefined);

    if (!location) {
      throw new AppError(
        'FETCH_FAILED',
        `Website returned a redirect (${response.status}) without a destination.`,
        422
      );
    }

    if (hop === MAX_REDIRECTS) {
      throw new AppError(
        'FETCH_FAILED',
        'The webpage redirected too many times.',
        422
      );
    }

    const resolvedRedirect = new URL(location, currentUrl).toString();
    currentUrl = validateAndNormalizeUrl(resolvedRedirect);
  }

  throw new AppError('FETCH_FAILED', 'Too many redirects while fetching webpage.', 422);
}

/**
 * Extracts readable title, description, and main text content from raw HTML.
 */
export function extractContentFromHtml(html: string, pageUrl: string): {
  title: string;
  description: string;
  text: string;
} {
  const $ = cheerio.load(html);

  const rawTitle =
    $('meta[property="og:title"]').attr('content') ||
    $('title').first().text() ||
    $('h1').first().text() ||
    pageUrl;

  const rawDescription =
    $('meta[name="description"]').attr('content') ||
    $('meta[property="og:description"]').attr('content') ||
    '';

  $(NOISE_SELECTORS).remove();

  // Add spacing around block elements before calling .text() so words don't mash together.
  $('p, h1, h2, h3, h4, h5, h6, li, blockquote, pre, tr, section, article, div, br').after(
    '\n'
  );

  let extracted = '';
  const primaryContainers = $('article, main, [role="main"]');

  if (primaryContainers.length > 0) {
    const primaryText = normalizeText(
      primaryContainers
        .map((_, el) => $(el).text())
        .get()
        .join('\n')
    );
    if (primaryText.length >= 120) {
      extracted = primaryText;
    }
  }

  if (!extracted) {
    $(BOILERPLATE_SELECTORS).remove();
    const bodyText = normalizeText($('body').text() || $.root().text());
    extracted = bodyText;
  }

  return {
    title: normalizeText(rawTitle) || pageUrl,
    description: normalizeText(rawDescription),
    text: extracted,
  };
}

/**
 * Fetches and scrapes a webpage URL into clean, bounded text ready for AI summarization.
 */
export async function scrapeWebpage(initialUrl: URL): Promise<ScrapedPage> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const { response, finalUrl } = await fetchWithSafeRedirects(initialUrl, controller.signal);

    if (!response.ok) {
      throw mapHttpStatusError(response.status);
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const isHtml =
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml+xml') ||
      contentType === '';
    const isPlainText = contentType.includes('text/plain');

    if (!isHtml && !isPlainText) {
      throw new AppError(
        'UNSUPPORTED_CONTENT',
        `Unsupported content type (${contentType.split(';')[0] || 'unknown'}). Please provide a standard HTML webpage URL.`,
        422
      );
    }

    const rawBody = await readResponseTextSafely(response, MAX_HTML_BYTES);

    let title = finalUrl;
    let description = '';
    let rawText = '';

    if (isPlainText) {
      rawText = normalizeText(rawBody);
    } else {
      const parsed = extractContentFromHtml(rawBody, finalUrl);
      title = parsed.title;
      description = parsed.description;
      rawText = parsed.text;
    }

    if (rawText.length < MIN_CONTENT_CHARS) {
      throw new AppError(
        'EMPTY_CONTENT',
        'Could not extract enough readable text from this page. It may be empty or require JavaScript rendering.',
        422
      );
    }

    const { text, truncated } = truncateCleanly(rawText, MAX_EXTRACTED_CHARS);
    const wordCount = countWords(text);
    const { text: excerpt } = truncateCleanly(text, EXCERPT_CHARS);

    return {
      url: initialUrl.toString(),
      finalUrl,
      title,
      description,
      text,
      excerpt,
      wordCount,
      characterCount: text.length,
      truncated,
    };
  } catch (error) {
    if (isAppError(error)) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new AppError(
        'FETCH_TIMEOUT',
        'Timed out while waiting for the webpage to respond. Please try another URL or retry shortly.',
        504
      );
    }
    throw new AppError(
      'FETCH_FAILED',
      'Failed to connect to the webpage. The site may be unreachable or blocking requests.',
      422
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
