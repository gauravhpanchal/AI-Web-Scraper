import assert from 'node:assert/strict';
import test from 'node:test';
import { AppError } from '../src/lib/errors';
import { extractContentFromHtml } from '../src/lib/scraper';
import { validateAndNormalizeUrl } from '../src/lib/url-validator';

test('validateAndNormalizeUrl normalizes valid URLs and adds https scheme', () => {
  const withScheme = validateAndNormalizeUrl('  https://example.com/article?id=1  ');
  assert.equal(withScheme.toString(), 'https://example.com/article?id=1');

  const withoutScheme = validateAndNormalizeUrl('example.com/blog');
  assert.equal(withoutScheme.toString(), 'https://example.com/blog');
});

test('validateAndNormalizeUrl rejects invalid inputs and unsafe schemes', () => {
  assert.throws(() => validateAndNormalizeUrl(''), AppError);
  assert.throws(() => validateAndNormalizeUrl('   '), AppError);
  assert.throws(() => validateAndNormalizeUrl(123), AppError);
  assert.throws(() => validateAndNormalizeUrl('https://example .com'), AppError);
  assert.throws(() => validateAndNormalizeUrl('javascript:alert(1)'), AppError);
  assert.throws(() => validateAndNormalizeUrl('ftp://example.com/file'), AppError);
  assert.throws(() => validateAndNormalizeUrl('https://user:pass@example.com'), AppError);
  assert.throws(() => validateAndNormalizeUrl(`https://example.com/${'a'.repeat(2050)}`), AppError);
});

test('validateAndNormalizeUrl blocks localhost and private IP SSRF targets', () => {
  const blocked = [
    'http://localhost:3000',
    'http://127.0.0.1:8080',
    'http://0.0.0.0',
    'http://[::1]:3000',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.1/admin',
    'http://192.168.1.1',
    'http://172.16.0.1',
    'http://internal.service.local',
    'http://metadata.google.internal',
  ];

  for (const url of blocked) {
    assert.throws(
      () => validateAndNormalizeUrl(url),
      (err: unknown) => err instanceof AppError && err.code === 'BLOCKED_URL',
      `Expected ${url} to be blocked`
    );
  }
});

test('extractContentFromHtml extracts article content and strips scripts/noise', () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <title>Sample Tech Article</title>
        <meta name="description" content="An overview of web scraping." />
        <style>.hidden { display: none; }</style>
      </head>
      <body>
        <nav>Home | About | Pricing</nav>
        <main>
          <article>
            <h1>Understanding Web Scraping</h1>
            <p>Web scraping extracts structured information from HTML documents so applications can analyze or summarize text.</p>
            <p>Clean parsing removes scripts, styles, and navigation chrome before passing text to an AI model.</p>
          </article>
        </main>
        <footer>Copyright 2026 Example Corp</footer>
        <script>console.log("ignore me");</script>
      </body>
    </html>
  `;

  const result = extractContentFromHtml(html, 'https://example.com/article');
  assert.equal(result.title, 'Sample Tech Article');
  assert.equal(result.description, 'An overview of web scraping.');
  assert.match(result.text, /Understanding Web Scraping/);
  assert.match(result.text, /Clean parsing removes scripts/);
  assert.doesNotMatch(result.text, /ignore me/);
  assert.doesNotMatch(result.text, /Home \| About \| Pricing/);
  assert.doesNotMatch(result.text, /Copyright 2026/);
});

test('extractContentFromHtml falls back to body when no main/article container exists', () => {
  const html = `
    <html>
      <head><title>Plain Page</title></head>
      <body>
        <header>Site Header</header>
        <div><p>This is a simple webpage without semantic main or article tags.</p></div>
        <footer>Site Footer</footer>
      </body>
    </html>
  `;

  const result = extractContentFromHtml(html, 'https://example.com');
  assert.equal(result.title, 'Plain Page');
  assert.match(result.text, /simple webpage without semantic main/);
  assert.doesNotMatch(result.text, /Site Header/);
  assert.doesNotMatch(result.text, /Site Footer/);
});
