import { describe, expect, it } from 'vitest';
import {
  applyResponse,
  looksCached,
  summariseResponse,
  type DocumentResponse,
  ageMs,
  computeLoadInfo,
  formatAge,
  formatLabel,
  stalenessLevel,
} from './freshness';

const T0 = 1_700_000_000_000;
const MIN = 60_000;
const HOUR = 60 * MIN;

describe('computeLoadInfo', () => {
  it('treats a normal navigation as loaded', () => {
    expect(computeLoadInfo(T0, { type: 'navigate' })).toEqual({ timestamp: T0, kind: 'loaded' });
  });

  it('detects reloads and history navigations', () => {
    expect(computeLoadInfo(T0, { type: 'reload' }).kind).toBe('reloaded');
    expect(computeLoadInfo(T0, { type: 'back_forward' }).kind).toBe('back_forward');
  });

  it('uses activation time for prerendered pages', () => {
    expect(computeLoadInfo(T0, { type: 'navigate', activationStart: 5000 })).toEqual({
      timestamp: T0 + 5000,
      kind: 'prerendered',
    });
  });

  it('falls back to timeOrigin when no navigation entry exists', () => {
    expect(computeLoadInfo(T0)).toEqual({ timestamp: T0, kind: 'loaded' });
  });
});

describe('ageMs', () => {
  it('clamps negative ages when the clock moved backwards', () => {
    expect(ageMs(T0, T0 - 10_000)).toBe(0);
  });
});

describe('formatAge', () => {
  it.each([
    [0, '<1m'],
    [59_999, '<1m'],
    [MIN, '1m'],
    [59 * MIN, '59m'],
    [HOUR, '1h'],
    [3 * HOUR + 12 * MIN, '3h 12m'],
    [24 * HOUR, '1d'],
    [52 * HOUR, '2d 4h'],
  ])('%i ms -> %s', (ms, expected) => {
    expect(formatAge(ms)).toBe(expected);
  });
});

describe('formatLabel', () => {
  it('combines verb and age', () => {
    expect(formatLabel({ timestamp: T0, kind: 'reloaded' }, T0 + 7 * MIN)).toBe('Reloaded 7m ago');
  });
});

describe('stalenessLevel', () => {
  it('uses default thresholds of 15 min and 2 h', () => {
    expect(stalenessLevel(14 * MIN)).toBe('fresh');
    expect(stalenessLevel(15 * MIN)).toBe('ageing');
    expect(stalenessLevel(2 * HOUR)).toBe('stale');
  });
});

describe('summariseResponse', () => {
  it('parses Date, Age and Last-Modified case-insensitively', () => {
    const r = summariseResponse('https://x.test/', true, [
      { name: 'date', value: 'Tue, 14 Nov 2023 22:13:20 GMT' },
      { name: 'AGE', value: '120' },
      { name: 'Last-Modified', value: 'Mon, 13 Nov 2023 00:00:00 GMT' },
    ]);
    expect(r).toEqual({
      url: 'https://x.test/',
      fromCache: true,
      date: Date.UTC(2023, 10, 14, 22, 13, 20),
      ageSec: 120,
      lastModified: Date.UTC(2023, 10, 13),
    });
  });

  it('ignores missing or malformed headers', () => {
    const r = summariseResponse('u', false, [
      { name: 'Date', value: 'not a date' },
      { name: 'Age', value: '-5' },
    ]);
    expect(r.date).toBeUndefined();
    expect(r.ageSec).toBeUndefined();
  });
});

describe('looksCached', () => {
  it('is true only for a zero-transfer document with a body', () => {
    expect(looksCached({ type: 'navigate', transferSize: 0, decodedBodySize: 900 })).toBe(true);
    expect(looksCached({ type: 'navigate', transferSize: 1200, decodedBodySize: 900 })).toBe(false);
    expect(looksCached({ type: 'navigate', transferSize: 0, decodedBodySize: 0 })).toBe(false);
    expect(looksCached(undefined)).toBe(false);
  });
});

describe('applyResponse', () => {
  const load = { timestamp: T0, kind: 'back_forward' as const };
  const resp = (over: Partial<DocumentResponse>): DocumentResponse => ({
    url: 'u',
    fromCache: false,
    ...over,
  });

  it('keeps the load time when there is no response info', () => {
    expect(applyResponse(load, undefined)).toMatchObject({ timestamp: T0, kind: 'back_forward' });
  });

  it('dates a browser-cache hit from the server Date minus Age', () => {
    const r = applyResponse(load, resp({ fromCache: true, date: T0 - 5 * HOUR, ageSec: 60 }));
    expect(r).toMatchObject({ kind: 'cached', timestamp: T0 - 5 * HOUR - 60_000, loadedAt: T0 });
  });

  it('trusts the page cache hint even if webRequest said network', () => {
    const r = applyResponse(load, resp({ date: T0 - 2 * MIN }), true);
    expect(r).toMatchObject({ kind: 'cached', timestamp: T0 - 2 * MIN });
  });

  it('marks a cache hit without a Date header as a minimum age', () => {
    expect(applyResponse(load, resp({ fromCache: true }))).toMatchObject({
      kind: 'cached',
      timestamp: T0,
      ageIsMinimum: true,
    });
  });

  it('ignores small clock skew on a network load', () => {
    const r = applyResponse(load, resp({ date: T0 - 2 * MIN }));
    expect(r.kind).toBe('back_forward');
    expect(r.timestamp).toBe(T0);
  });

  it('flags an old copy from a CDN or service worker even over the network', () => {
    const r = applyResponse(load, resp({ date: T0, ageSec: 3 * 3600 }));
    expect(r).toMatchObject({ kind: 'cached', timestamp: T0 - 3 * HOUR });
  });

  it('never dates content later than the load (server clock ahead)', () => {
    const r = applyResponse(load, resp({ fromCache: true, date: T0 + 10 * MIN }));
    expect(r.timestamp).toBe(T0);
  });
});

describe('formatLabel for cached copies', () => {
  it('shows age as "old", with + when it is a minimum', () => {
    expect(formatLabel({ timestamp: T0, kind: 'cached' }, T0 + 5 * HOUR)).toBe('Cached copy · 5h old');
    expect(formatLabel({ timestamp: T0, kind: 'cached', ageIsMinimum: true }, T0 + 3 * MIN)).toBe(
      'Cached copy · 3m+ old',
    );
  });
});
