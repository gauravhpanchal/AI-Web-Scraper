'use client';

import { ArrowRight, Link2, Loader2, X } from 'lucide-react';
import type { FormEvent } from 'react';

const SAMPLE_URLS = [
  { label: 'Example.com', url: 'https://example.com' },
  { label: 'Wikipedia: Web scraping', url: 'https://en.wikipedia.org/wiki/Web_scraping' },
  { label: 'MDN: HTTP overview', url: 'https://developer.mozilla.org/en-US/docs/Web/HTTP/Overview' },
];

interface ScraperFormProps {
  url: string;
  isLoading: boolean;
  validationError: string | null;
  onUrlChange: (nextUrl: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function ScraperForm({
  url,
  isLoading,
  validationError,
  onUrlChange,
  onSubmit,
  onCancel,
}: ScraperFormProps) {
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isLoading) {
      onSubmit();
    }
  };

  return (
    <div className="w-full space-y-3">
      <form onSubmit={handleFormSubmit} noValidate className="w-full">
        <label htmlFor="webpage-url-input" className="sr-only">
          Webpage URL
        </label>
        <div
          className={`flex flex-col gap-2 rounded-2xl border bg-white p-2 shadow-sm transition-colors sm:flex-row sm:items-center dark:bg-zinc-900 ${
            validationError
              ? 'border-red-400 focus-within:border-red-500 dark:border-red-500/70'
              : 'border-zinc-200 focus-within:border-zinc-900 dark:border-zinc-800 dark:focus-within:border-zinc-400'
          }`}
        >
          <div className="relative flex flex-1 items-center">
            <Link2
              className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-zinc-400"
              aria-hidden="true"
            />
            <input
              id="webpage-url-input"
              type="url"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              placeholder="Paste a webpage URL (e.g. https://example.com)"
              value={url}
              onChange={(event) => onUrlChange(event.target.value)}
              disabled={isLoading}
              aria-invalid={Boolean(validationError)}
              aria-describedby={validationError ? 'url-validation-error' : undefined}
              className="w-full bg-transparent px-3 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
            {url && !isLoading && (
              <button
                type="button"
                onClick={() => onUrlChange('')}
                aria-label="Clear URL"
                className="mr-1 rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900/20 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Loading...</span>
                </>
              ) : (
                <>
                  <span>Summarize</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>

            {isLoading && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-zinc-200 px-3 py-2.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      </form>

      {validationError && (
        <p id="url-validation-error" role="alert" className="px-1 text-xs text-red-600 dark:text-red-400">
          {validationError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 px-1 text-xs text-zinc-500 dark:text-zinc-400">
        <span>Try:</span>
        {SAMPLE_URLS.map((sample) => (
          <button
            key={sample.url}
            type="button"
            disabled={isLoading}
            onClick={() => onUrlChange(sample.url)}
            className="rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-600 transition-colors hover:border-zinc-300 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-200"
          >
            {sample.label}
          </button>
        ))}
      </div>
    </div>
  );
}
