import { describe, expect, it } from 'vitest';
import { safeAdminRedirect } from './safe-redirect';

describe('safeAdminRedirect', () => {
  it('keeps admin paths', () => {
    expect(safeAdminRedirect('/admin/monitors/abc')).toBe('/admin/monitors/abc');
  });

  it.each(['https://evil.example', '//evil.example', '/status/demo', '/admin\\@evil', null, 42])(
    'falls back to /admin for %s',
    (next) => {
      expect(safeAdminRedirect(next)).toBe('/admin');
    },
  );
});
