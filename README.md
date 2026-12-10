# AI Web Scraper

A clean, minimal full-stack web application built with **Next.js (App Router + TypeScript)** that accepts any webpage URL, scrapes its readable HTML text on the server, and summarizes it using the **Google Gemini API**.

## Features

- **Minimal UI**: Single-purpose URL input, sample URLs, accessible `"Loading..."` state with cancellation, copy-to-clipboard, and expandable scraped-text preview.
- **Modular Architecture**: Separation of concerns across URL validation/SSRF protection, HTML scraping, Gemini AI summarization, API route handling, and UI components.
- **Edge-Case & Error Handling**:
  - Validates URL syntax, restricts schemes to `http://` and `https://`, and blocks localhost/private-network SSRF targets (including across redirects).
  - Enforces fetch timeouts (`12s`), redirect hop caps, response byte limits (`2 MB`), and content-type validation (`text/html`, `application/xhtml+xml`, `text/plain`).
  - Strips `<script>`, `<style>`, navigation, and boilerplate tags using Cheerio, preferring `<article>`/`<main>` content when present.
  - Handles missing/invalid Gemini API keys, rate limits (`429`), upstream HTTP errors (`403`/`404`/`5xx`), empty JS-only pages, and malformed payloads cleanly without crashing.

## Tech Stack

- **Framework**: Next.js 16 (App Router, React 19, TypeScript)
- **Styling**: Tailwind CSS v4 + Lucide Icons
- **HTML Scraping**: `cheerio` + Node `fetch`
- **AI Integration**: `@google/genai` (Google Gemini API)

## Project Structure

```text
ai-web-scraper/
├── .env.example                    # Environment variable template
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── health/route.ts     # GET /api/health — service & key configuration check
│   │   │   └── summarize/route.ts  # POST /api/summarize — scrape & summarize endpoint
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx                # Main minimal frontend page
│   ├── components/
│   │   ├── ScraperForm.tsx         # URL input form, validation, Loading/Cancel buttons
│   │   ├── SummaryDisplay.tsx      # Loading skeleton, error alert, and AI summary card
│   │   └── WebScraperApp.tsx       # Client state & request lifecycle orchestration
│   ├── lib/
│   │   ├── errors.ts               # Typed AppError class
│   │   ├── gemini.ts               # Google Gemini API client & structured summary parser
│   │   ├── scraper.ts              # Safe HTTP fetch, redirect checks & Cheerio extractor
│   │   ├── summarize-client.ts     # Frontend API helper & client-side validation
│   │   └── url-validator.ts        # URL normalization & private-IP/SSRF guards
│   └── types/
│       └── summary.ts              # Shared TypeScript interfaces
└── tests/
    └── unit.test.ts                # Unit tests for URL validation & HTML text extraction
```

## Running Locally (Frontend + Backend)

Because this app uses Next.js App Router, **both the frontend UI and the backend API (`/api/summarize`) run together from one Next.js server**.

### 1. Prerequisites

- **Node.js 20+** (Node.js 22+ recommended) and **npm**
- A free **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)

### 2. Install Dependencies

```bash
git clone <your-public-repo-url>
cd ai-web-scraper
npm install
```

### 3. Configure Environment Variables (`.env.local`)

Create a `.env.local` file in the **root directory** of the project (`ai-web-scraper/.env.local`) — right next to `package.json`:

```bash
cp .env.example .env.local
```

Open `.env.local` and paste your Gemini API key:

```env
GEMINI_API_KEY=AIzaSy...your_actual_key_here
```

> **Note:** `.env.local` is gitignored so your API key is never committed. The key is only read on the server inside `src/lib/gemini.ts` and is never exposed to the browser. You can also optionally set `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite` with automatic fallback if unavailable).

### 4. Start the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser:
- **Frontend**: `http://localhost:3000`
- **Backend API**: `http://localhost:3000/api/summarize` (`POST`) and `http://localhost:3000/api/health` (`GET`)

### 5. Run Tests, Lint & Production Build

```bash
npm test
npm run lint
npm run build
```

## API Reference

### `POST /api/summarize`

**Request Body:**

```json
{
  "url": "https://example.com"
}
```

**Success Response (`200 OK`):**

```json
{
  "ok": true,
  "page": {
    "url": "https://example.com/",
    "finalUrl": "https://example.com/",
    "title": "Example Domain",
    "description": "",
    "excerpt": "Example Domain This domain is for use in illustrative examples...",
    "wordCount": 28,
    "characterCount": 165,
    "truncated": false
  },
  "summary": {
    "summary": "A concise overview of the page...",
    "keyPoints": ["Key takeaway 1", "Key takeaway 2"],
    "readingTimeMinutes": 1
  },
  "model": "gemini-4-hydrogen"
}
```

**Error Response (`4xx` / `5xx`):**

```json
{
  "ok": false,
  "error": {
    "code": "INVALID_URL",
    "message": "Human-readable explanation of what went wrong."
  }
}
```

## Deploying (Vercel / Render)

### Deploy on Vercel (Recommended)

1. Push this repository to a public GitHub repository.
2. Import the repository in [Vercel](https://vercel.com/new).
3. In **Project Settings → Environment Variables**, add:
   - `GEMINI_API_KEY` = your Google AI Studio API key
4. Click **Deploy**.

### Deploy on Render

1. Create a new **Web Service** on [Render](https://render.com) connected to your GitHub repo.
2. Set **Build Command** to `npm install && npm run build` and **Start Command** to `npm start`.
3. Add `GEMINI_API_KEY` in the **Environment** tab and set **Health Check Path** to `/api/health`.
