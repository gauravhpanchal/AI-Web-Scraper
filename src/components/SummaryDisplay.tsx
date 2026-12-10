'use client';

import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileText,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { useState } from 'react';
import type { SummarizeSuccessResponse } from '@/types/summary';

interface SummaryDisplayProps {
  isLoading: boolean;
  error: string | null;
  data: SummarizeSuccessResponse | null;
  onRetry: () => void;
}

function formatHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function SummaryDisplay({ isLoading, error, data, onRetry }: SummaryDisplayProps) {
  const [copied, setCopied] = useState(false);
  const [showExcerpt, setShowExcerpt] = useState(false);

  if (isLoading) {
    return (
      <section
        aria-live="polite"
        aria-busy="true"
        className="w-full rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="mb-4 flex items-center gap-2 text-sm font-medium text-zinc-700 dark:text-zinc-200">
          <Sparkles className="h-4 w-4 animate-pulse text-zinc-500" aria-hidden="true" />
          <span>Loading... Scraping webpage and generating summary</span>
        </div>
        <div className="space-y-3 animate-pulse">
          <div className="h-5 w-2/3 rounded bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-3.5 w-1/3 rounded bg-zinc-100 dark:bg-zinc-800/70" />
          <div className="pt-3 space-y-2">
            <div className="h-4 w-full rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-4 w-11/12 rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-4 w-4/5 rounded bg-zinc-100 dark:bg-zinc-800" />
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section
        role="alert"
        className="w-full rounded-2xl border border-red-200 bg-red-50/70 p-5 text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
      >
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />
          <div className="flex-1 space-y-2">
            <h2 className="text-sm font-semibold">Unable to summarize webpage</h2>
            <p className="text-sm leading-relaxed text-red-800 dark:text-red-300">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-800 transition-colors hover:bg-red-50 dark:border-red-800 dark:bg-red-950 dark:text-red-200 dark:hover:bg-red-900/60"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!data) {
    return null;
  }

  const handleCopy = async () => {
    const formatted = [
      data.page.title,
      data.page.finalUrl,
      '',
      data.summary.summary,
      ...(data.summary.keyPoints.length > 0
        ? ['', 'Key Takeaways:', ...data.summary.keyPoints.map((point) => `- ${point}`)]
        : []),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(formatted);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts; fail silently.
    }
  };

  return (
    <article className="w-full space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <header className="flex flex-col gap-3 border-b border-zinc-100 pb-4 sm:flex-row sm:items-start sm:justify-between dark:border-zinc-800">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
              {formatHostname(data.page.finalUrl)}
            </span>
            <span>{data.page.wordCount.toLocaleString()} words scraped</span>
            <span aria-hidden="true">·</span>
            <span>~{data.summary.readingTimeMinutes} min read</span>
            {data.page.truncated && (
              <>
                <span aria-hidden="true">·</span>
                <span title="Long pages are trimmed before sending to Gemini">Trimmed</span>
              </>
            )}
          </div>

          <h2 className="text-lg font-semibold leading-snug text-zinc-900 dark:text-zinc-50">
            {data.page.title}
          </h2>

          <a
            href={data.page.finalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex max-w-full items-center gap-1 truncate text-xs text-zinc-500 underline-offset-4 hover:text-zinc-900 hover:underline dark:text-zinc-400 dark:hover:text-zinc-200"
          >
            <span className="truncate">{data.page.finalUrl}</span>
            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
          </a>
        </div>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </header>

      <section className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>AI Summary</span>
        </div>
        <p className="text-sm leading-relaxed text-zinc-800 sm:text-[15px] dark:text-zinc-200">
          {data.summary.summary}
        </p>
      </section>

      {data.summary.keyPoints.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Key Takeaways
          </h3>
          <ul className="space-y-2">
            {data.summary.keyPoints.map((point, index) => (
              <li
                key={index}
                className="flex items-start gap-2.5 text-sm leading-relaxed text-zinc-700 dark:text-zinc-300"
              >
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400 dark:bg-zinc-500"
                />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="border-t border-zinc-100 pt-3 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setShowExcerpt((prev) => !prev)}
          aria-expanded={showExcerpt}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
        >
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{showExcerpt ? 'Hide scraped text preview' : 'View scraped text preview'}</span>
          {showExcerpt ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        {showExcerpt && (
          <p className="mt-3 rounded-xl bg-zinc-50 p-3.5 font-mono text-xs leading-relaxed text-zinc-600 dark:bg-zinc-950 dark:text-zinc-400">
            {data.page.excerpt}
          </p>
        )}
      </footer>
    </article>
  );
}
