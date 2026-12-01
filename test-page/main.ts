// Test harness only.
import { fakeStorage } from './fake-storage';

//   ?age=3h      fakes an older page by shifting Date.now() forward
//   ?cached=5h   fakes the background worker reporting a cache hit whose
//                server Date is 5h old ("nodate" = cache hit, no Date header)
//   ?rule=1,5    adds a site rule for this host: ageing after 1 min, stale after 5
// The buttons fake the background worker's in-app navigation messages.
const params = new URLSearchParams(location.search);
const unit: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000 };
const parseDuration = (raw: string) => {
  let ms = 0;
  for (const [, n, u] of raw.matchAll(/(\d+)([dhms])/g)) ms += Number(n) * unit[u!]!;
  return ms;
};

// Let the test harness inspect the pill: force its shadow root open.
const realAttach = Element.prototype.attachShadow;
Element.prototype.attachShadow = function (init) {
  return realAttach.call(this, { ...init, mode: 'open' });
};

const realNow = Date.now.bind(Date);
let offset = parseDuration(params.get('age') ?? '');
Date.now = () => realNow() + offset;

const cached = params.get('cached');
const reply = !cached
  ? null
  : cached === 'nodate'
    ? { url: location.href, fromCache: true }
    : { url: location.href, fromCache: true, date: realNow() - parseDuration(cached), ageSec: 0 };

type Listener = (msg: unknown) => void;
const listeners: Listener[] = [];
const [ageingAfterMin, staleAfterMin] = (params.get('rule') ?? '').split(',').map(Number);
// ?rule overrides; otherwise use whatever the test options page saved.
const ruleStorage = {
  sync: {
    get: async () => ({
      settings: { siteRules: [{ pattern: location.hostname, ageingAfterMin, staleAfterMin }] },
    }),
  },
  onChanged: { addListener: () => {} },
};
(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    sendMessage: async () => reply,
    onMessage: { addListener: (l: Listener) => listeners.push(l) },
  },
  storage: ageingAfterMin ? ruleStorage : fakeStorage,
};

// Mirrors chrome.webNavigation.onHistoryStateUpdated -> spaNavigated.
const emitSpa = () =>
  listeners.forEach((l) => l({ type: 'spaNavigated', url: location.href, timeStamp: Date.now() }));

const on = (id: string, fn: () => void) => document.getElementById(id)!.addEventListener('click', fn);
let view = 0;
on('push', () => {
  const url = new URL(location.href);
  url.searchParams.set('view', String(++view));
  history.pushState({}, '', url);
  emitSpa();
});
on('replace-same', () => {
  history.replaceState({ scroll: scrollY }, '', location.href);
  emitSpa();
});
on('advance', () => {
  offset += 10 * 60_000;
  window.dispatchEvent(new Event('focus')); // makes the pill re-render now
});
on('hash', () => {
  location.hash = `section-${++view}`; // Chrome sends no history event for this
});

document.getElementById('fs')!.addEventListener('click', () => {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
});

await import('../src/content/index');
export {};
