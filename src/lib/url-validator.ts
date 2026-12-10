import { lookup } from 'node:dns/promises';
import net from 'node:net';
import { AppError } from '@/lib/errors';

const MAX_URL_LENGTH = 2048;

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

/**
 * Checks whether an IPv4 address belongs to a private, loopback, link-local,
 * or otherwise non-routable range.
 */
function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part) || part < 0 || part > 255)) {
    return true;
  }

  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // Carrier-grade NAT
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // Private RFC 1918
  if (a === 192 && b === 168) return true; // Private RFC 1918
  if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

/**
 * Checks whether an IPv6 address is loopback, unspecified, link-local,
 * unique-local, or an IPv4-mapped private address.
 */
function isPrivateIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase().split('%')[0];

  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('fe80:') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) {
    return true; // Link-local fe80::/10
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true; // Unique local fc00::/7
  }
  if (normalized.startsWith('ff')) {
    return true; // Multicast
  }

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const mappedIpv4 = normalized.slice('::ffff:'.length);
    if (net.isIPv4(mappedIpv4)) {
      return isPrivateIpv4(mappedIpv4);
    }
  }

  return false;
}

/**
 * Returns true if an IP string (v4 or v6) is non-public/unsafe to fetch.
 */
export function isPrivateIpAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIpv4(ip);
  if (version === 6) return isPrivateIpv6(ip);
  return true;
}

/**
 * Validates, normalizes, and performs static SSRF checks on a user-supplied URL.
 */
export function validateAndNormalizeUrl(rawInput: unknown): URL {
  if (typeof rawInput !== 'string') {
    throw new AppError('INVALID_URL', 'Please provide a URL as text.', 400);
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new AppError('INVALID_URL', 'Please enter a webpage URL to summarize.', 400);
  }

  if (trimmed.length > MAX_URL_LENGTH) {
    throw new AppError(
      'INVALID_URL',
      `URL is too long (maximum ${MAX_URL_LENGTH} characters).`,
      400
    );
  }

  if (/\s/.test(trimmed)) {
    throw new AppError('INVALID_URL', 'URL cannot contain spaces.', 400);
  }

  // Prepend https:// only when no explicit scheme is present.
  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new AppError(
      'INVALID_URL',
      'That does not look like a valid URL. Try something like https://example.com.',
      400
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AppError(
      'INVALID_URL',
      'Only http:// and https:// webpage URLs are supported.',
      400
    );
  }

  if (parsed.username || parsed.password) {
    throw new AppError(
      'BLOCKED_URL',
      'URLs with embedded credentials are not allowed.',
      400
    );
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    throw new AppError('INVALID_URL', 'The URL is missing a hostname.', 400);
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new AppError(
      'BLOCKED_URL',
      'Local or internal network addresses cannot be scraped.',
      400
    );
  }

  if (net.isIP(hostname) && isPrivateIpAddress(hostname)) {
    throw new AppError(
      'BLOCKED_URL',
      'Private or non-routable IP addresses cannot be scraped.',
      400
    );
  }

  if (!net.isIP(hostname) && !hostname.includes('.')) {
    throw new AppError(
      'INVALID_URL',
      'Please enter a complete domain name (for example, https://example.com).',
      400
    );
  }

  return parsed;
}

/**
 * Resolves the target hostname via DNS and ensures every resolved IP is public.
 */
export async function assertPublicHost(url: URL): Promise<void> {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname)) {
    if (isPrivateIpAddress(hostname)) {
      throw new AppError(
        'BLOCKED_URL',
        'Private or non-routable IP addresses cannot be scraped.',
        400
      );
    }
    return;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await lookup(hostname, { all: true });
  } catch {
    throw new AppError(
      'FETCH_FAILED',
      `Could not resolve domain "${hostname}". Please verify the URL is correct and reachable.`,
      422
    );
  }

  if (records.length === 0) {
    throw new AppError(
      'FETCH_FAILED',
      `No DNS records found for "${hostname}".`,
      422
    );
  }

  if (records.some((record) => isPrivateIpAddress(record.address))) {
    throw new AppError(
      'BLOCKED_URL',
      'That domain resolves to a private network address and cannot be scraped.',
      400
    );
  }
}
