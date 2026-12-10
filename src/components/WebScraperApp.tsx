'use client';

import { useEffect, useRef, useState } from 'react';
import { ScraperForm } from '@/components/ScraperForm';
import { SummaryDisplay } from '@/components/SummaryDisplay';
import {
  ClientRequestError,
  requestPageSummary,
  validateUrlInput,
} from '@/lib/summarize-client';
import type { SummarizeSuccessResponse } from '@/types/summary';

export function WebScraperApp() {
  const [url, setUrl] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SummarizeSuccessResponse | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleUrlChange = (nextUrl: string) => {
    setUrl(nextUrl);
    if (validationError) {
      setValidationError(null);
    }
  };

  const handleSummarize = async () => {
    const clientError = validateUrlInput(url);
    if (clientError) {
      setValidationError(clientError);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setValidationError(null);
    setError(null);
    setIsLoading(true);

    try {
      const summaryResponse = await requestPageSummary(url, controller.signal);
      setResult(summaryResponse);
    } catch (err) {
      if (err instanceof ClientRequestError && err.isAborted) {
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Something went wrong while summarizing this webpage.';
      setError(message);
      setResult(null);
    } finally {
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
      }
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsLoading(false);
  };

  return (
    <div className="w-full space-y-6">
      <ScraperForm
        url={url}
        isLoading={isLoading}
        validationError={validationError}
        onUrlChange={handleUrlChange}
        onSubmit={handleSummarize}
        onCancel={handleCancel}
      />

      <SummaryDisplay
        isLoading={isLoading}
        error={error}
        data={result}
        onRetry={handleSummarize}
      />
    </div>
  );
}
