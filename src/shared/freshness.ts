/**
 * Pure freshness logic: no DOM, no chrome APIs, so it is easy to unit test.
 */

/** How the content currently on screen came to be. */
export type RefreshKind =
  | 'loaded' // normal navigation (typed URL, link click)
  | 'reloaded' // user or script reload
  | 'back_forward' // history navigation (may be a cached copy)
  | 'prerendered' // prerendered, then shown to the user
  | 'navigated' // in-app (SPA) navigation — wired up in milestone 4
  | 'cached'; // shown from a cache; timestamp = when the server produced it

export interface FreshnessInfo {
  /** Epoch ms of the best estimate of when this content was produced. */
  timestamp: number;
  kind: RefreshKind;
  /** True when the real age is unknown and `timestamp` is only a lower bound. */
  ageIsMinimum?: boolean;
  /** Epoch ms the tab loaded the document (may differ from `timestamp`). */
  loadedAt?: number;
  /** From the `Last-Modified` header, for the tooltip only. */
  lastModified?: number;
}

/** What the background worker learned about the main document's HTTP response. */
export interface DocumentResponse {
  url: string;
  /** Chrome served the response from its HTTP cache. */
  fromCache: boolean;
  /** `Date` header, epoch ms. */
  date?: number;
  /** `Age` header, seconds the response sat in a shared cache (CDN/proxy). */
  ageSec?: number;
  /** `Last-Modified` header, epoch ms. */
  lastModified?: number;
}

export interface HeaderLike {
  name: string;
  value?: string;
}

/**
 * How much older than the load time the server's `Date` must be before we call
 * the page a cached copy even though Chrome fetched it over the network (a CDN,
 * proxy or service worker handed out an old copy). Tolerates clock skew.
 */
export const STALE_COPY_TOLERANCE_MS = 5 * 60_000;

export type StalenessLevel = 'fresh' | 'ageing' | 'stale';

export interface Thresholds {
  /** Below this age (ms) the page is fresh. */
  ageingAfterMs: number;
  /** At or above this age (ms) the page is stale. */
  staleAfterMs: number;
}

export const DEFAULT_THRESHOLDS: Thresholds = {
  ageingAfterMs: 15 * 60_000,
  staleAfterMs: 2 * 60 * 60_000,
};

/** Minimal shape of PerformanceNavigationTiming that we rely on. */
export interface NavigationEntryLike {
  type: string;
  activationStart?: number;
  transferSize?: number;
  decodedBodySize?: number;
}

/** The page's own evidence that the document came from Chrome's HTTP cache. */
export function looksCached(entry?: NavigationEntryLike): boolean {
  return entry?.transferSize === 0 && (entry.decodedBodySize ?? 0) > 0;
}

/**
 * Work out when the current document was loaded.
 *
 * @param timeOrigin `performance.timeOrigin` (epoch ms the navigation started)
 * @param entry      `performance.getEntriesByType('navigation')[0]`, if available
 */
export function computeLoadInfo(timeOrigin: number, entry?: NavigationEntryLike): FreshnessInfo {
  const activationStart = entry?.activationStart ?? 0;

  // A prerendered page was fetched before the user saw it; activationStart is
  // the offset (ms from timeOrigin) when it was actually shown.
  if (activationStart > 0) {
    return { timestamp: timeOrigin + activationStart, kind: 'prerendered' };
  }

  switch (entry?.type) {
    case 'reload':
      return { timestamp: timeOrigin, kind: 'reloaded' };
    case 'back_forward':
      return { timestamp: timeOrigin, kind: 'back_forward' };
    default:
      return { timestamp: timeOrigin, kind: 'loaded' };
  }
}

export function parseHttpDate(value?: string): number | undefined {
  if (!value) return undefined;
  const t = Date.parse(value);
  return Number.isFinite(t) ? t : undefined;
}

export function parseAgeHeader(value?: string): number | undefined {
  if (!value || !/^\s*\d+\s*$/.test(value)) return undefined;
  return Number(value);
}

/** Pull the headers we care about out of a webRequest header list. */
export function summariseResponse(
  url: string,
  fromCache: boolean,
  headers: HeaderLike[] = [],
): DocumentResponse {
  const get = (name: string) => headers.find((h) => h.name.toLowerCase() === name)?.value;
  return {
    url,
    fromCache,
    date: parseHttpDate(get('date')),
    ageSec: parseAgeHeader(get('age')),
    lastModified: parseHttpDate(get('last-modified')),
  };
}

/**
 * Correct the load time using the HTTP response.
 *
 * - Served from Chrome's cache: the content dates from `Date − Age`, not from
 *   when the tab loaded it. Without a `Date` header we only know it is *at
 *   least* as old as the load.
 * - Served over the network but `Date − Age` is well before the load (an old
 *   copy from a CDN, proxy or service worker): same correction.
 * - Otherwise the load time stands.
 *
 * @param cacheHint the page's own signal that it came from cache
 *                  (navigation entry with transferSize 0)
 */
export function applyResponse(
  load: FreshnessInfo,
  resp: DocumentResponse | undefined,
  cacheHint = false,
): FreshnessInfo {
  const fromCache = cacheHint || (resp?.fromCache ?? false);
  const base: FreshnessInfo = { ...load, loadedAt: load.timestamp, lastModified: resp?.lastModified };

  if (resp?.date !== undefined) {
    // Never later than the load itself (server clock ahead of ours).
    const producedAt = Math.min(resp.date - (resp.ageSec ?? 0) * 1000, load.timestamp);
    const olderBy = load.timestamp - producedAt;
    if (fromCache || olderBy > STALE_COPY_TOLERANCE_MS) {
      return { ...base, timestamp: producedAt, kind: 'cached' };
    }
    return base;
  }

  if (fromCache) return { ...base, kind: 'cached', ageIsMinimum: true };
  return base;
}

/** Age in ms, clamped so a clock moved backwards never yields a negative age. */
export function ageMs(timestamp: number, now: number): number {
  return Math.max(0, now - timestamp);
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Compact human age: "<1m", "7m", "3h 12m", "2d 4h". */
export function formatAge(ms: number): string {
  if (ms < MIN) return '<1m';
  if (ms < HOUR) return `${Math.floor(ms / MIN)}m`;
  if (ms < DAY) {
    const h = Math.floor(ms / HOUR);
    const m = Math.floor((ms % HOUR) / MIN);
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(ms / DAY);
  const h = Math.floor((ms % DAY) / HOUR);
  return h ? `${d}d ${h}h` : `${d}d`;
}

const KIND_VERB: Record<RefreshKind, string> = {
  loaded: 'Loaded',
  reloaded: 'Reloaded',
  back_forward: 'Revisited',
  prerendered: 'Loaded',
  navigated: 'Navigated',
  cached: 'Cached copy',
};

/** Pill text, e.g. "Loaded 3h 12m ago" or "Cached copy · 5h old". */
export function formatLabel(info: FreshnessInfo, now: number): string {
  const age = formatAge(ageMs(info.timestamp, now));
  if (info.kind === 'cached') {
    return `${KIND_VERB.cached} · ${age}${info.ageIsMinimum ? '+' : ''} old`;
  }
  return `${KIND_VERB[info.kind]} ${age} ago`;
}

/** Multi-line hover text with exact times. */
export function formatTooltip(info: FreshnessInfo, fmt: (t: number) => string): string {
  const lines: string[] = [];
  if (info.kind === 'cached') {
    lines.push(
      info.ageIsMinimum
        ? 'Shown from cache; original time unknown'
        : `Server produced this copy at ${fmt(info.timestamp)}`,
    );
    if (info.loadedAt !== undefined) lines.push(`Tab loaded it at ${fmt(info.loadedAt)}`);
  } else {
    lines.push(`Content from ${fmt(info.timestamp)}`);
  }
  if (info.lastModified !== undefined) lines.push(`Server says last modified ${fmt(info.lastModified)}`);
  return lines.join('\n');
}

export function stalenessLevel(age: number, t: Thresholds = DEFAULT_THRESHOLDS): StalenessLevel {
  if (age >= t.staleAfterMs) return 'stale';
  if (age >= t.ageingAfterMs) return 'ageing';
  return 'fresh';
}
