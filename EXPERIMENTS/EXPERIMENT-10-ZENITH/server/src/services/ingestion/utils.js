import { IngestionMeta } from '../../models/IngestionMeta.js';

export class RateLimitError extends Error {
  constructor(message, { rateLimitRemaining = 0, retryAfterSec = 3600 } = {}) {
    super(message);
    this.name = 'RateLimitError';
    this.rateLimitRemaining = rateLimitRemaining;
    this.retryAfterSec = retryAfterSec;
  }
}

export function toFiniteNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : null;
}

export function formatDateUTC(date) {
  return date.toISOString().slice(0, 10);
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchJsonWithRetry(url, { timeoutMs = 15000, maxRetries = 2, sourceLabel = 'API' } = {}) {
  let lastError = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'Zenith-Astronomy-Tracker/1.0',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });

      const rateLimitRemaining = toFiniteNumber(response.headers.get('x-ratelimit-remaining'));

      if (response.status === 429) {
        const retryAfterHeader = toFiniteNumber(response.headers.get('retry-after'));
        throw new RateLimitError(`${sourceLabel} rate limit exceeded (HTTP 429)`, {
          rateLimitRemaining: rateLimitRemaining ?? 0,
          retryAfterSec: retryAfterHeader ?? 3600,
        });
      }

      if (!response.ok) {
        const bodySnippet = await response.text().catch(() => '');
        const err = new Error(
          `${sourceLabel} HTTP ${response.status}: ${bodySnippet.slice(0, 180) || response.statusText}`
        );
        if (response.status >= 500 && attempt < maxRetries) {
          lastError = err;
          await sleep(1500 * (attempt + 1));
          continue;
        }
        throw err;
      }

      const data = await response.json();
      return { data, rateLimitRemaining };
    } catch (error) {
      if (error instanceof RateLimitError) {
        throw error;
      }
      lastError = error;
      if (attempt < maxRetries) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
    }
  }

  throw lastError;
}

export async function recordIngestionMeta(source, patch) {
  await IngestionMeta.findOneAndUpdate(
    { source },
    { $set: { source, ...patch } },
    { upsert: true, new: true }
  );
}

export async function getIngestionMeta(source) {
  return IngestionMeta.findOne({ source }).lean();
}
