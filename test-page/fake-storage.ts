// Test harness only: chrome.storage.sync and .local lookalikes backed by
// localStorage, so the options page and the test page share settings like the
// real thing (including change events across tabs).
type ChangeListener = (changes: Record<string, { newValue?: unknown }>, area: string) => void;
const listeners: ChangeListener[] = [];
const keyFor = (area: string) => `fake-chrome-storage-${area}`;

const read = (area: string): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem(keyFor(area)) ?? '{}');
  } catch {
    return {};
  }
};

window.addEventListener('storage', (e) => {
  for (const area of ['sync', 'local']) {
    if (e.key !== keyFor(area)) continue;
    const all = read(area);
    const changes = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { newValue: v }]));
    listeners.forEach((l) => l(changes, area));
  }
});

const makeArea = (area: string) => ({
  get: async (key: string) => ({ [key]: read(area)[key] }),
  set: async (items: Record<string, unknown>) => {
    localStorage.setItem(keyFor(area), JSON.stringify({ ...read(area), ...items }));
  },
  remove: async (key: string) => {
    const all = read(area);
    delete all[key];
    localStorage.setItem(keyFor(area), JSON.stringify(all));
  },
});

export const fakeStorage = {
  sync: makeArea('sync'),
  local: makeArea('local'),
  onChanged: { addListener: (l: ChangeListener) => listeners.push(l) },
};
