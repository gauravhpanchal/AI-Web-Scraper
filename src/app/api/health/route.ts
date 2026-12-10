import { connection, NextResponse } from 'next/server';

export async function GET() {
  await connection();

  return NextResponse.json({
    ok: true,
    service: 'ai-web-scraper',
    aiConfigured: Boolean(
      (process.env.GEMINI_API_KEY?.trim() &&
        process.env.GEMINI_API_KEY.trim() !== 'your_gemini_api_key_here') ||
        process.env.GOOGLE_API_KEY?.trim()
    ),
  });
}
