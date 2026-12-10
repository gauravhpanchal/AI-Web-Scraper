import { WebScraperApp } from '@/components/WebScraperApp';

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col items-center bg-zinc-50 px-4 py-12 text-zinc-900 sm:px-6 sm:py-20 dark:bg-zinc-950 dark:text-zinc-100">
      <main className="w-full max-w-2xl space-y-8">
        <header className="space-y-2 text-center sm:text-left">
          <p className="text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
            AI Web Scraper
          </p>
          <h1 className="text-3xl font-semibold tracking-tight text-zinc-950 sm:text-4xl dark:text-zinc-50">
            Summarize any webpage in seconds.
          </h1>
          <p className="text-sm leading-relaxed text-zinc-600 sm:text-base dark:text-zinc-400">
            Paste a URL below to extract its readable content and generate a concise summary
            with Google Gemini.
          </p>
        </header>

        <WebScraperApp />
      </main>
    </div>
  );
}
