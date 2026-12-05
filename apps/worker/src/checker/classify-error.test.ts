import { describe, expect, it } from 'vitest';
import { classifyFetchError } from './classify-error';

function fetchFailed(cause: object): TypeError {
  return new TypeError('fetch failed', { cause });
}

function codeError(code: string, message = code): Error {
  return Object.assign(new Error(message), { code });
}

describe('classifyFetchError', () => {
  it('detects timeouts from AbortSignal.timeout', () => {
    const error = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    expect(classifyFetchError(error).kind).toBe('TIMEOUT');
  });

  it('detects timeouts reported by undici', () => {
    expect(classifyFetchError(fetchFailed(codeError('UND_ERR_CONNECT_TIMEOUT'))).kind).toBe(
      'TIMEOUT',
    );
  });

  it.each([
    ['ENOTFOUND', 'DNS'],
    ['EAI_AGAIN', 'DNS'],
    ['ECONNREFUSED', 'CONNECTION'],
    ['ECONNRESET', 'CONNECTION'],
    ['UND_ERR_SOCKET', 'CONNECTION'],
    ['CERT_HAS_EXPIRED', 'TLS'],
    ['DEPTH_ZERO_SELF_SIGNED_CERT', 'TLS'],
    ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'TLS'],
    ['ERR_TLS_CERT_ALTNAME_INVALID', 'TLS'],
  ])('maps %s to %s', (code, kind) => {
    expect(classifyFetchError(fetchFailed(codeError(code))).kind).toBe(kind);
  });

  it('keeps the most specific message', () => {
    const error = fetchFailed(codeError('ENOTFOUND', 'getaddrinfo ENOTFOUND example.invalid'));
    expect(classifyFetchError(error)).toEqual({
      kind: 'DNS',
      message: 'getaddrinfo ENOTFOUND example.invalid',
    });
  });

  it('finds the code deep in the cause chain', () => {
    const error = fetchFailed({ message: 'wrapper', cause: codeError('ECONNREFUSED') });
    expect(classifyFetchError(error).kind).toBe('CONNECTION');
  });

  it('falls back to UNKNOWN', () => {
    expect(classifyFetchError(new Error('weird'))).toEqual({ kind: 'UNKNOWN', message: 'weird' });
    expect(classifyFetchError('not an error')).toEqual({
      kind: 'UNKNOWN',
      message: 'Erreur inconnue',
    });
  });
});
