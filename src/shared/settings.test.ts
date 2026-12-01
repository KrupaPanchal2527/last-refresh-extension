import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  cornerFor,
  nearestCorner,
  siteKey,
  formatMinutes,
  isBlocked,
  patternError,
  thresholdError,
  matchScore,
  normalisePattern,
  normaliseSettings,
  resolveThresholds,
  type Settings,
} from './settings';

const MIN = 60_000;

describe('normalisePattern', () => {
  it.each([
    ['Example.com', 'example.com'],
    ['https://www.example.com/', 'www.example.com'],
    ['*.example.com', 'example.com'],
    ['  github.com/My-Org/  ', 'github.com/my-org'],
  ])('%s -> %s', (input, out) => expect(normalisePattern(input)).toBe(out));
});

describe('matchScore', () => {
  const u = (s: string) => new URL(s);

  it('matches the host and its subdomains, not lookalikes', () => {
    expect(matchScore('example.com', u('https://example.com/'))).toBeGreaterThan(0);
    expect(matchScore('example.com', u('https://app.example.com/x'))).toBeGreaterThan(0);
    expect(matchScore('example.com', u('https://notexample.com/'))).toBe(-1);
    expect(matchScore('example.com', u('https://example.com.evil.test/'))).toBe(-1);
  });

  it('matches path prefixes on segment boundaries', () => {
    expect(matchScore('github.com/org', u('https://github.com/org'))).toBeGreaterThan(0);
    expect(matchScore('github.com/org', u('https://github.com/org/repo'))).toBeGreaterThan(0);
    expect(matchScore('github.com/org', u('https://github.com/organic'))).toBe(-1);
  });

  it('scores more specific patterns higher', () => {
    const url = u('https://app.example.com/reports/q3');
    const host = matchScore('example.com', url);
    const sub = matchScore('app.example.com', url);
    const path = matchScore('app.example.com/reports', url);
    expect(sub).toBeGreaterThan(host);
    expect(path).toBeGreaterThan(sub);
  });
});

describe('resolveThresholds', () => {
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    defaults: { ageingAfterMin: 15, staleAfterMin: 120 },
    siteRules: [
      { pattern: 'example.com', ageingAfterMin: 60, staleAfterMin: 600 },
      { pattern: 'trade.example.com', ageingAfterMin: 1, staleAfterMin: 5 },
    ],
  };

  it('uses defaults when nothing matches', () => {
    const r = resolveThresholds(settings, 'https://other.test/');
    expect(r.rule).toBeUndefined();
    expect(r.thresholds).toEqual({ ageingAfterMs: 15 * MIN, staleAfterMs: 120 * MIN });
  });

  it('picks the most specific rule regardless of order', () => {
    const r = resolveThresholds(settings, 'https://trade.example.com/btc');
    expect(r.rule?.pattern).toBe('trade.example.com');
    expect(r.thresholds.staleAfterMs).toBe(5 * MIN);
  });

  it('copes with URLs it cannot parse', () => {
    expect(resolveThresholds(settings, 'not a url').rule).toBeUndefined();
  });
});

describe('normaliseSettings', () => {
  it('returns defaults for empty or garbage storage', () => {
    expect(normaliseSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normaliseSettings('nope')).toEqual(DEFAULT_SETTINGS);
  });

  it('drops invalid rules and keeps valid ones', () => {
    const s = normaliseSettings({
      defaults: { ageingAfterMin: 10, staleAfterMin: 60 },
      siteRules: [
        { pattern: 'ok.com', ageingAfterMin: 1, staleAfterMin: 2 },
        { pattern: 'backwards.com', ageingAfterMin: 10, staleAfterMin: 5 },
        { pattern: 'zero.com', ageingAfterMin: 0, staleAfterMin: 5 },
        { pattern: '   ', ageingAfterMin: 1, staleAfterMin: 2 },
        { ageingAfterMin: 1, staleAfterMin: 2 },
      ],
    });
    expect(s.defaults).toEqual({ ageingAfterMin: 10, staleAfterMin: 60 });
    expect(s.siteRules.map((r) => r.pattern)).toEqual(['ok.com']);
  });
});

describe('formatMinutes', () => {
  it.each([
    [5, '5m'],
    [120, '2h'],
    [90, '1h 30m'],
    [1440, '1d'],
    [1500, '1d 1h'],
  ])('%i -> %s', (min, out) => expect(formatMinutes(min)).toBe(out));
});

describe('blocklist and position', () => {
  it('normalises, de-duplicates and drops empty blocklist entries', () => {
    const s = normaliseSettings({ blocklist: ['Mail.Google.com', 'mail.google.com/', '  ', 42] });
    expect(s.blocklist).toEqual(['mail.google.com']);
  });

  it('falls back to bottom-right for an unknown position', () => {
    expect(normaliseSettings({ position: 'middle' }).position).toBe('bottom-right');
    expect(normaliseSettings({ position: 'top-left' }).position).toBe('top-left');
  });

  it('blocks matching sites and their subdomains only', () => {
    const s = { ...DEFAULT_SETTINGS, blocklist: ['google.com'] };
    expect(isBlocked(s, 'https://mail.google.com/u/0')).toBe(true);
    expect(isBlocked(s, 'https://example.com/')).toBe(false);
  });

  it('ignores ports in patterns', () => {
    expect(normalisePattern('localhost:5174')).toBe('localhost');
    expect(normalisePattern('http://localhost:5174/app')).toBe('localhost/app');
  });
});

describe('form validation', () => {
  it.each(['example.com', 'github.com/my-org', 'localhost', '*.example.com', 'https://x.io/'])(
    'accepts %s',
    (p) => expect(patternError(p)).toBeNull(),
  );

  it.each(['', '   ', 'not a site', 'exa mple.com', '-bad.com'])('rejects "%s"', (p) =>
    expect(patternError(p)).not.toBeNull(),
  );

  it('checks thresholds', () => {
    expect(thresholdError(15, 120)).toBeNull();
    expect(thresholdError(5, 5)).toBeNull();
    expect(thresholdError(0, 5)).not.toBeNull();
    expect(thresholdError(1.5, 5)).not.toBeNull();
    expect(thresholdError(10, 5)).not.toBeNull();
  });
});

describe('nearestCorner', () => {
  it.each([
    [10, 10, 'top-left'],
    [990, 10, 'top-right'],
    [10, 790, 'bottom-left'],
    [990, 790, 'bottom-right'],
    [500, 400, 'bottom-right'], // exact centre goes bottom-right
  ] as const)('(%i, %i) -> %s', (x, y, out) => expect(nearestCorner(x, y, 1000, 800)).toBe(out));
});

describe('siteKey and cornerFor', () => {
  it('drops www. and lowercases', () => {
    expect(siteKey('WWW.Example.com')).toBe('example.com');
    expect(siteKey('app.example.com')).toBe('app.example.com');
    expect(siteKey('')).toBeUndefined();
  });

  it('looks up a saved corner by site, ignoring junk values', () => {
    const corners = { 'example.com': 'top-left', 'bad.com': 'middle' };
    expect(cornerFor(corners, 'www.example.com')).toBe('top-left');
    expect(cornerFor(corners, 'bad.com')).toBeUndefined();
    expect(cornerFor(corners, 'other.com')).toBeUndefined();
  });
});
