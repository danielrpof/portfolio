// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { analyticsEnabled } from '@/lib/analytics';

describe('analyticsEnabled', () => {
  it('is off when no deployment variable is set', () => {
    expect(analyticsEnabled({})).toBe(false);
  });

  it('is off for a development environment', () => {
    expect(analyticsEnabled({ VERCEL_ENV: 'development' })).toBe(false);
  });

  it.each(['', 'Production', 'staging'])(
    'is off for the unknown VERCEL_ENV %j',
    (value) => {
      expect(analyticsEnabled({ VERCEL_ENV: value })).toBe(false);
    },
  );

  it('is on for a preview deployment', () => {
    expect(analyticsEnabled({ VERCEL_ENV: 'preview' })).toBe(true);
  });

  it('is on for a production deployment', () => {
    expect(analyticsEnabled({ VERCEL_ENV: 'production' })).toBe(true);
  });

  it('ignores the Node build mode', () => {
    expect(analyticsEnabled({ NODE_ENV: 'production' })).toBe(false);
  });
});
