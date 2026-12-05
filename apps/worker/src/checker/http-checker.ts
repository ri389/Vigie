import type { CheckResult, HttpMethod } from '@vigie/core';
import { classifyFetchError } from './classify-error';

export interface HttpCheckConfig {
  url: string;
  method: HttpMethod;
  timeoutMs: number;
  expectedStatus: number;
  keyword: string | null;
}

/** Upper bound on the body read to look for a keyword. */
export const MAX_BODY_BYTES = 1024 * 1024;

const USER_AGENT = 'Vigie/1.0 (uptime monitor)';

/** Error messages are stored and sent in alerts: keep them short. */
function truncate(message: string, max = 500): string {
  return message.length > max ? `${message.slice(0, max - 1)}…` : message;
}

/**
 * Reads at most `maxBytes` of a body and reports whether `keyword` occurs in it.
 * Stops as soon as the keyword is found. Decodes as UTF-8, carrying a small overlap
 * between chunks so a keyword split across two chunks is still found.
 */
async function bodyContains(
  body: ReadableStream<Uint8Array>,
  keyword: string,
  maxBytes: number,
): Promise<boolean> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let window = '';
  let bytesRead = 0;
  try {
    while (bytesRead < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value.subarray(0, maxBytes - bytesRead);
      bytesRead += chunk.byteLength;
      window += decoder.decode(chunk, { stream: true });
      if (window.includes(keyword)) return true;
      window = window.slice(-keyword.length);
    }
    return (window + decoder.decode()).includes(keyword);
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

/**
 * Performs one HTTP check. Never throws: every failure becomes a DOWN result
 * with a classified error.
 *
 * The response time is measured until the response headers are received (the
 * service's latency), not including the download of the body. The timeout, on
 * the other hand, covers the whole check, keyword search included.
 */
export async function runHttpCheck(
  config: HttpCheckConfig,
  now: () => Date = () => new Date(),
): Promise<CheckResult> {
  const checkedAt = now();
  const start = performance.now();
  const signal = AbortSignal.timeout(config.timeoutMs);

  let response: Response;
  try {
    response = await fetch(config.url, {
      method: config.method,
      signal,
      redirect: 'follow',
      headers: { 'user-agent': USER_AGENT, accept: '*/*' },
    });
  } catch (error) {
    const { kind, message } = classifyFetchError(error);
    return {
      status: 'DOWN',
      checkedAt,
      statusCode: null,
      responseTimeMs: null,
      errorKind: kind,
      errorMessage:
        kind === 'TIMEOUT'
          ? `No response within ${String(config.timeoutMs)} ms`
          : truncate(message),
    };
  }

  const responseTimeMs = Math.round(performance.now() - start);
  const statusCode = response.status;

  if (statusCode !== config.expectedStatus) {
    await response.body?.cancel().catch(() => undefined);
    return {
      status: 'DOWN',
      checkedAt,
      statusCode,
      responseTimeMs,
      errorKind: 'UNEXPECTED_STATUS',
      errorMessage: `Expected HTTP ${String(config.expectedStatus)}, got ${String(statusCode)}`,
    };
  }

  if (config.keyword !== null) {
    let found: boolean;
    try {
      found = response.body
        ? await bodyContains(response.body, config.keyword, MAX_BODY_BYTES)
        : false;
    } catch (error) {
      const { kind, message } = classifyFetchError(error);
      return {
        status: 'DOWN',
        checkedAt,
        statusCode,
        responseTimeMs,
        errorKind: kind,
        errorMessage:
          kind === 'TIMEOUT'
            ? `Response body not received within ${String(config.timeoutMs)} ms`
            : truncate(message),
      };
    }
    if (!found) {
      return {
        status: 'DOWN',
        checkedAt,
        statusCode,
        responseTimeMs,
        errorKind: 'KEYWORD_MISSING',
        errorMessage: truncate(`Keyword "${config.keyword}" not found in the response`),
      };
    }
  } else {
    await response.body?.cancel().catch(() => undefined);
  }

  return { status: 'UP', checkedAt, statusCode, responseTimeMs };
}
