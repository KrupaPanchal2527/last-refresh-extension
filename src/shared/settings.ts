/**
 * User settings: default staleness thresholds plus per-site overrides.
 * Pure functions here; the chrome.storage wiring is at the bottom.
 */
import { DEFAULT_THRESHOLDS, type Thresholds } from './freshness';

const MIN = 60_000;

/** Thresholds in minutes, which is how people think about and type them. */
export interface ThresholdMinutes {
  ageingAfterMin: number;
  staleAfterMin: number;
}

/**
 * `pattern` is a hostname, optionally followed by a path prefix:
 *   "example.com"          example.com and every subdomain (www., app., ...)
 *   "github.com/my-org"    only pages under github.com/my-org
 */
export interface SiteRule extends ThresholdMinutes {
  pattern: string;
}

export const PILL_POSITIONS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;
export type PillPosition = (typeof PILL_POSITIONS)[number];

export interface Settings {
  defaults: ThresholdMinutes;
  siteRules: SiteRule[];
  /** Patterns (same syntax as site rules) where the pill is never shown. */
  blocklist: string[];
  position: PillPosition;
}

export const DEFAULT_SETTINGS: Settings = {
  defaults: {
    ageingAfterMin: DEFAULT_THRESHOLDS.ageingAfterMs / MIN,
    staleAfterMin: DEFAULT_THRESHOLDS.staleAfterMs / MIN,
  },
  siteRules: [],
  blocklist: [],
  position: 'bottom-right',
};

export const SETTINGS_KEY = 'settings';

function validMinutes(t: unknown): t is ThresholdMinutes {
  if (typeof t !== 'object' || t === null) return false;
  const { ageingAfterMin: a, staleAfterMin: s } = t as Record<string, unknown>;
  return (
    typeof a === 'number' &&
    typeof s === 'number' &&
    Number.isFinite(a) &&
    Number.isFinite(s) &&
    a > 0 &&
    s >= a
  );
}

/** Clean up whatever is in storage: bad or missing values fall back to defaults. */
export function normaliseSettings(raw: unknown): Settings {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const defaults = validMinutes(obj.defaults) ? obj.defaults : DEFAULT_SETTINGS.defaults;
  const siteRules = Array.isArray(obj.siteRules)
    ? obj.siteRules
        .filter((r): r is SiteRule => validMinutes(r) && typeof (r as SiteRule).pattern === 'string')
        .map((r) => ({
          pattern: normalisePattern(r.pattern),
          ageingAfterMin: r.ageingAfterMin,
          staleAfterMin: r.staleAfterMin,
        }))
        .filter((r) => r.pattern.length > 0)
    : [];
  const blocklist = Array.isArray(obj.blocklist)
    ? [
        ...new Set(
          obj.blocklist
            .filter((p): p is string => typeof p === 'string')
            .map(normalisePattern)
            .filter((p) => p.length > 0),
        ),
      ]
    : [];
  const position = PILL_POSITIONS.includes(obj.position as PillPosition)
    ? (obj.position as PillPosition)
    : DEFAULT_SETTINGS.position;
  return {
    defaults: { ageingAfterMin: defaults.ageingAfterMin, staleAfterMin: defaults.staleAfterMin },
    siteRules,
    blocklist,
    position,
  };
}

/**
 * Problem with a pattern as typed in the options page, or null if it's fine.
 * Accepts a hostname with an optional path: "example.com", "github.com/org".
 */
export function patternError(pattern: string): string | null {
  const p = normalisePattern(pattern);
  if (!p) return 'Enter a site, e.g. example.com';
  const host = p.split('/')[0]!;
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(host) || host.startsWith('-')) {
    return 'Use a site name like example.com or github.com/my-org';
  }
  return null;
}

/** Problem with a pair of thresholds as typed, or null if they're fine. */
export function thresholdError(ageingAfterMin: number, staleAfterMin: number): string | null {
  if (!Number.isInteger(ageingAfterMin) || ageingAfterMin < 1) return 'Amber time must be a whole number of minutes, at least 1';
  if (!Number.isInteger(staleAfterMin) || staleAfterMin < 1) return 'Red time must be a whole number of minutes, at least 1';
  if (staleAfterMin < ageingAfterMin) return 'Red time must be the same as or later than amber time';
  return null;
}

/** True when the pill should not appear on this page at all. */
export function isBlocked(settings: Settings, href: string): boolean {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return false;
  }
  return settings.blocklist.some((p) => matchScore(p, url) >= 0);
}

/** "https://WWW.Example.com:8080/foo/" -> "www.example.com/foo"; "*.x.com" -> "x.com". */
export function normalisePattern(pattern: string): string {
  return pattern
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^\*\./, '')
    .replace(/:\d+(?=\/|$)/, '') // ports aren't part of a site rule
    .replace(/\/+$/, '');
}

/**
 * How well `pattern` matches `url`, or -1 if it doesn't. Higher is more
 * specific: more hostname labels first, then a longer path prefix.
 */
export function matchScore(pattern: string, url: URL): number {
  const p = normalisePattern(pattern);
  const slash = p.indexOf('/');
  const host = slash === -1 ? p : p.slice(0, slash);
  const path = slash === -1 ? '' : p.slice(slash);
  const urlHost = url.hostname.toLowerCase();

  if (!host || !(urlHost === host || urlHost.endsWith(`.${host}`))) return -1;
  if (path) {
    const urlPath = url.pathname.toLowerCase();
    if (!(urlPath === path || urlPath.startsWith(`${path}/`))) return -1;
  }
  return host.split('.').length * 10_000 + path.length;
}

export interface ResolvedThresholds {
  thresholds: Thresholds;
  /** The site rule that applied, if any. */
  rule?: SiteRule;
}

/** Pick the most specific site rule for this URL, else the defaults. */
export function resolveThresholds(settings: Settings, href: string): ResolvedThresholds {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { thresholds: toMs(settings.defaults) };
  }
  let best: SiteRule | undefined;
  let bestScore = -1;
  for (const rule of settings.siteRules) {
    const score = matchScore(rule.pattern, url);
    if (score > bestScore) {
      best = rule;
      bestScore = score;
    }
  }
  return best ? { thresholds: toMs(best), rule: best } : { thresholds: toMs(settings.defaults) };
}

function toMs(t: ThresholdMinutes): Thresholds {
  return { ageingAfterMs: t.ageingAfterMin * MIN, staleAfterMs: t.staleAfterMin * MIN };
}

/** "90" -> "1h 30m", for tooltips. */
export function formatMinutes(min: number): string {
  if (min < 60) return `${min}m`;
  if (min < 1440) return min % 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min / 60}h`;
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  return h ? `${d}d ${h}h` : `${d}d`;
}

// --- chrome.storage wiring -------------------------------------------------

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(SETTINGS_KEY);
  return normaliseSettings(stored[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.sync.set({ [SETTINGS_KEY]: settings });
}

export function onSettingsChanged(cb: (s: Settings) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[SETTINGS_KEY];
    if (area === 'sync' && change) cb(normaliseSettings(change.newValue));
  });
}

// --- per-site pill corner (set by dragging) ---------------------------------
// Kept in chrome.storage.local, not sync: it's device-specific (screen layout)
// and would eat into sync's small quota.

export const CORNERS_KEY = 'siteCorners';

/** Which corner of a w×h viewport the point (x, y) is closest to. */
export function nearestCorner(x: number, y: number, w: number, h: number): PillPosition {
  const v = y < h / 2 ? 'top' : 'bottom';
  const hz = x < w / 2 ? 'left' : 'right';
  return `${v}-${hz}`;
}

/**
 * The key a site is remembered under: hostname without a leading "www.", so
 * hiding on www.example.com also covers example.com and its subdomains.
 * Undefined for pages without a hostname (file://, etc.).
 */
export function siteKey(hostname: string): string | undefined {
  const h = hostname.toLowerCase().replace(/^www\./, '');
  return h || undefined;
}

export function cornerFor(corners: Record<string, unknown>, hostname: string): PillPosition | undefined {
  const key = siteKey(hostname);
  const c = key ? corners[key] : undefined;
  return PILL_POSITIONS.includes(c as PillPosition) ? (c as PillPosition) : undefined;
}

export async function loadSiteCorners(): Promise<Record<string, PillPosition>> {
  const stored = await chrome.storage.local.get(CORNERS_KEY);
  const raw = stored[CORNERS_KEY];
  return typeof raw === 'object' && raw !== null ? (raw as Record<string, PillPosition>) : {};
}

export async function saveSiteCorner(hostname: string, corner: PillPosition): Promise<void> {
  const key = siteKey(hostname);
  if (!key) return;
  const corners = await loadSiteCorners();
  await chrome.storage.local.set({ [CORNERS_KEY]: { ...corners, [key]: corner } });
}

export async function clearSiteCorners(): Promise<void> {
  await chrome.storage.local.remove(CORNERS_KEY);
}

export function onSiteCornersChanged(cb: (corners: Record<string, unknown>) => void): void {
  chrome.storage.onChanged.addListener((changes, area) => {
    const change = changes[CORNERS_KEY];
    if (area === 'local' && change) {
      const v = change.newValue;
      cb(typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {});
    }
  });
}
