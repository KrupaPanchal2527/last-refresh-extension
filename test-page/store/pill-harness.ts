// Store-screenshot harness: mounts the real content script on a mock site.
//   ?age=3h12m   page loaded this long ago
//   ?cached=5h   background worker reports a cache hit this old
//   ?nav=1       an in-app navigation happens right after load
import { fakeStorage } from '../fake-storage';

const params = new URLSearchParams(location.search);
const unit: Record<string, number> = { d: 86_400_000, h: 3_600_000, m: 60_000, s: 1000 };
const parse = (raw: string) => {
  let ms = 0;
  for (const [, n, u] of raw.matchAll(/(\d+)([dhms])/g)) ms += Number(n) * unit[u!]!;
  return ms;
};

const realNow = Date.now.bind(Date);
const offset = parse(params.get('age') ?? '');
// Demo video: the recorder moves the clock with lrSetAge(ms). The pill
// re-renders on window focus, so firing it shows the new age at once.
let demoOffset = 0;
Date.now = () => realNow() + offset + demoOffset;
(window as unknown as { lrSetAge: (ms: number) => void }).lrSetAge = (ms) => {
  demoOffset = ms;
  window.dispatchEvent(new Event('focus'));
};

const cached = params.get('cached');
const reply = cached
  ? { url: location.href, fromCache: true, date: realNow() + offset - parse(cached), ageSec: 0 }
  : null;

type Listener = (msg: unknown) => void;
const listeners: Listener[] = [];
(globalThis as unknown as { chrome: unknown }).chrome = {
  runtime: {
    sendMessage: async () => reply,
    onMessage: { addListener: (l: Listener) => listeners.push(l) },
  },
  storage: fakeStorage,
};

await import('../../src/content/index');

if (params.get('nav')) {
  setTimeout(() => {
    history.pushState({}, '', `${location.pathname}?view=reports`);
    listeners.forEach((l) => l({ type: 'spaNavigated', url: location.href, timeStamp: Date.now() }));
  }, 50);
}
export {};
