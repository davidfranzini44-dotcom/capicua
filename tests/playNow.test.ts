// «Jugar ahora», tapped before signing in: the intent survives the sign-in and is answered once.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rememberPlayNow, takePlayNow } from '../src/lib/playNow';

describe('play now, after coming in', () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => { kept.set(k, v); },
      removeItem: (k: string) => { kept.delete(k); },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('remembered, then answered exactly once', () => {
    rememberPlayNow(1_000);
    expect(takePlayNow(60_000)).toBe(true);
    expect(takePlayNow(61_000)).toBe(false);
  });

  it('nothing to answer when it was never tapped', () => {
    expect(takePlayNow(1_000)).toBe(false);
  });

  it('a stale one (the sign-in was abandoned) is dropped', () => {
    rememberPlayNow(1_000);
    expect(takePlayNow(1_000 + 11 * 60_000)).toBe(false);
    expect(takePlayNow(1_000 + 60_000)).toBe(false);
  });

  it('a browser without storage: just the home screen', () => {
    vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => {} });
    expect(() => rememberPlayNow()).not.toThrow();
    expect(takePlayNow()).toBe(false);
  });
});
