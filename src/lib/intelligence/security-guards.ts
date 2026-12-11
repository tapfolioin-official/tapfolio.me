/**
 * URL & SSRF Validation Helpers for Tapfolio Intelligence
 */

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const PRIVATE_OR_METADATA_IP_REGEX =
  /^(10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|192\.168\.|169\.254\.|0\.0\.0\.0|127\.|localhost|::1)/i;

export function assertLoopbackUrl(rawUrl: string, label = 'Local endpoint'): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`SSRF_BLOCKED: ${label} must use http or https.`);
  }
  if (!LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error(
      `SSRF_BLOCKED: ${label} must resolve to a local loopback address (127.0.0.1 or localhost). Remote hosts are forbidden.`
    );
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function assertSafeExternalAiUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== 'https:') {
    throw new Error('SSRF_BLOCKED: External OpenAI-compatible endpoints must use HTTPS.');
  }
  if (PRIVATE_OR_METADATA_IP_REGEX.test(parsed.hostname)) {
    throw new Error('SSRF_BLOCKED: Private, loopback, or cloud metadata hostnames are forbidden for external AI endpoints.');
  }
  return parsed.toString().replace(/\/+$/, '');
}

export function safeParseToolArguments(raw: unknown): Record<string, any> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, any>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw || '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 30000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
