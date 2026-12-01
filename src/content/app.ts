import {
  ageMs,
  applyResponse,
  computeLoadInfo,
  formatLabel,
  formatTooltip,
  looksCached,
  stalenessLevel,
  type FreshnessInfo,
  type NavigationEntryLike,
} from '../shared/freshness';
import {
  sameDocumentUrl,
  type ExtensionMessage,
  type GetDocumentResponseReply,
} from '../shared/messages';
import {
  DEFAULT_SETTINGS,
  cornerFor,
  formatMinutes,
  isBlocked,
  loadSettings,
  loadSiteCorners,
  onSettingsChanged,
  onSiteCornersChanged,
  resolveThresholds,
  saveSettings,
  saveSiteCorner,
  siteKey,
  type PillPosition,
  type Settings,
} from '../shared/settings';
import { mountPill } from './pill';

/**
 * Everything the content script does on a page. Called from index.ts only for
 * real HTML documents.
 */
export function start(): void {
  /** How often to refresh the label while the tab is visible. */
  const TICK_MS = 15_000;

  const navEntry = performance.getEntriesByType('navigation')[0] as NavigationEntryLike | undefined;
  const loadInfo = computeLoadInfo(performance.timeOrigin, navEntry);
  const cacheHint = looksCached(navEntry);

  // Show the load time straight away; correct it once the background worker
  // tells us about the HTTP response (usually a few ms later).
  let info: FreshnessInfo = applyResponse(loadInfo, undefined, cacheHint);

  const site = siteKey(location.hostname);
  const pill = mountPill({
    onCornerChosen: (corner) => {
      siteCorner = corner;
      void saveSiteCorner(location.hostname, corner).catch(() => {});
    },
    onHideRequested: site ? requestHide : undefined,
  });
  let timer: number | undefined;

  const fmtTime = (t: number) => new Date(t).toLocaleString();

  let settings: Settings = DEFAULT_SETTINGS;
  let settingsReady = false;
  /** Corner the user dragged the pill to on this site, overriding the default. */
  let siteCorner: PillPosition | undefined;

  /** The pill shows only once settings are known, off blocked sites, outside fullscreen. */
  function syncVisibility(): void {
    const hidden =
      !settingsReady || isBlocked(settings, location.href) || document.fullscreenElement !== null;
    pill.setHidden(hidden);
  }

  function applySettings(next: Settings): void {
    settings = next;
    settingsReady = true;
    pill.setPosition(siteCorner ?? settings.position);
    syncVisibility();
    render();
  }

  /**
   * × on the pill: hide it on this site. The save is delayed a few seconds so
   * "Undo" can cancel it without the setting flickering in other tabs.
   */
  const UNDO_MS = 5000;
  let pendingHide: { timer: number; done(): void } | null = null;

  function requestHide(): void {
    if (!site || pendingHide) return;
    const commit = () => {
      if (!pendingHide) return;
      window.clearTimeout(pendingHide.timer);
      pendingHide.done();
      pendingHide = null;
      const next = { ...settings, blocklist: [...settings.blocklist, site] };
      applySettings(next); // hide now, even before storage confirms
      void saveSettings(next).catch(() => {});
    };
    const { done } = pill.showUndo(`Hidden on ${site}`, () => {
      if (!pendingHide) return;
      window.clearTimeout(pendingHide.timer);
      pendingHide.done();
      pendingHide = null;
    });
    pendingHide = { timer: window.setTimeout(commit, UNDO_MS), done };
    // Leaving the page within the undo window still keeps the user's choice.
    window.addEventListener('pagehide', commit, { once: true });
  }

  function render(): void {
    const now = Date.now();
    const age = ageMs(info.timestamp, now);
    // Resolved on every render: an in-app navigation can move to a path with
    // its own rule (e.g. "github.com/my-org").
    const { thresholds, rule } = resolveThresholds(settings, location.href);
    const staleAfter = formatMinutes(thresholds.staleAfterMs / 60_000);
    const ruleLine = rule ? `Stale after ${staleAfter} (rule: ${rule.pattern})` : `Stale after ${staleAfter} (default)`;
    pill.update(
      formatLabel(info, now),
      stalenessLevel(age, thresholds),
      `${formatTooltip(info, fmtTime)}\n${ruleLine}`,
    );
  }

  async function initSettings(): Promise<void> {
    try {
      // A corner is a nicety; never let it block the real settings.
      const [loaded, corners] = await Promise.all([
        loadSettings(),
        loadSiteCorners().catch(() => ({})),
      ]);
      siteCorner = cornerFor(corners, location.hostname);
      applySettings(loaded);
      onSettingsChanged(applySettings);
      onSiteCornersChanged((next) => {
        siteCorner = cornerFor(next, location.hostname);
        pill.setPosition(siteCorner ?? settings.position);
      });
    } catch {
      // Storage unavailable (extension context gone): show with defaults
      // rather than not at all.
      applySettings(DEFAULT_SETTINGS);
    }
  }

  /** Last URL we dated the content for (hash ignored when comparing). */
  let currentUrl = location.href;
  let navigatedInApp = false;

  async function fetchResponseInfo(): Promise<void> {
    try {
      const msg: ExtensionMessage = {
        type: 'getDocumentResponse',
        documentUrl: (navEntry as PerformanceEntry | undefined)?.name,
      };
      const reply = (await chrome.runtime.sendMessage(msg)) as GetDocumentResponseReply;
      // An in-app navigation may have happened while we waited; it wins.
      if (reply && !navigatedInApp) {
        info = applyResponse(loadInfo, reply, cacheHint);
        render();
      }
    } catch {
      // Extension reloaded/updated underneath us, or not running as an
      // extension (test page). The load time is still a good answer.
    }
  }

  /**
   * The app changed the URL without reloading (pushState, replaceState or an
   * in-app back/forward). A new view usually means freshly fetched data, so the
   * timer resets and the label says "Navigated" to be honest about what happened.
   * replaceState calls that don't change the URL (common for saving scroll
   * position or state) are ignored.
   */
  function onSpaNavigated(url: string, timeStamp: number): void {
    if (sameDocumentUrl(url, currentUrl)) return;
    currentUrl = url;
    navigatedInApp = true;
    info = { timestamp: Math.min(timeStamp, Date.now()), kind: 'navigated' };
    syncVisibility(); // the new path may be on (or off) the blocklist
    render();
  }

  function onMessage(msg: ExtensionMessage): void {
    if (msg?.type === 'spaNavigated') onSpaNavigated(msg.url, msg.timeStamp);
  }

  /**
   * Background tabs have their timers throttled (or frozen), so instead of
   * trusting the interval we re-render whenever the tab becomes visible again.
   * The age is always computed from the wall clock, so it jumps correctly after
   * the laptop wakes from sleep.
   */
  function onVisibilityChange(): void {
    window.clearInterval(timer);
    timer = undefined;
    if (document.visibilityState === 'visible') {
      render();
      timer = window.setInterval(render, TICK_MS);
    }
  }

  document.addEventListener('visibilitychange', onVisibilityChange);
  document.addEventListener('fullscreenchange', syncVisibility);
  window.addEventListener('focus', render);
  // Restored from the back/forward cache: the page (and `info`) is exactly as it
  // was, so we keep the original timestamp and just refresh the label.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) render();
  });

  // Absent on the local test page, which isn't running as an extension.
  if (typeof chrome !== 'undefined') chrome.runtime?.onMessage?.addListener(onMessage);

  onVisibilityChange();
  render();
  void fetchResponseInfo();
  void initSettings();
}
