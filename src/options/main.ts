/**
 * Options page: thresholds, per-site rules, hidden sites, pill position.
 * Changes save automatically once every field is valid.
 */
import './options.css';
import logoUrl from '../../assets/logo.svg';
import {
  DEFAULT_SETTINGS,
  PILL_POSITIONS,
  clearSiteCorners,
  formatMinutes,
  loadSettings,
  loadSiteCorners,
  normalisePattern,
  normaliseSettings,
  patternError,
  saveSettings,
  thresholdError,
  type PillPosition,
  type Settings,
} from '../shared/settings';

const POSITION_LABELS: Record<PillPosition, string> = {
  'bottom-right': 'Bottom right',
  'bottom-left': 'Bottom left',
  'top-right': 'Top right',
  'top-left': 'Top left',
};

// Static markup only; user-entered values are always set via .value/.textContent.
const app = document.getElementById('app')!;
app.innerHTML = /* html */ `
  <main>
    <header>
      <img class="logo" src="${logoUrl}" alt="" width="32" height="32" />
      <h1>Last Refresh</h1>
      <div class="legend" aria-hidden="true">
        <span><i class="dot fresh"></i>Fresh</span>
        <span><i class="dot ageing"></i>Ageing</span>
        <span><i class="dot stale"></i>Stale</span>
      </div>
    </header>
    <p class="lede">Choose when a page counts as old. Changes apply to open tabs straight away.</p>

    <section aria-labelledby="h-defaults">
      <h2 id="h-defaults">Default thresholds</h2>
      <p>Used on every site that has no rule of its own.</p>
      <div class="thresholds">
        <label class="field"><i class="dot ageing"></i>Amber after
          <input id="def-ageing" type="number" min="1" step="1" inputmode="numeric" /> min
          <span class="hint" id="def-ageing-hint"></span>
        </label>
        <label class="field"><i class="dot stale"></i>Red after
          <input id="def-stale" type="number" min="1" step="1" inputmode="numeric" /> min
          <span class="hint" id="def-stale-hint"></span>
        </label>
      </div>
      <p class="err" id="def-err" role="alert" style="color:var(--danger);margin:10px 0 0"></p>
    </section>

    <section aria-labelledby="h-rules">
      <h2 id="h-rules">Site rules</h2>
      <p>Stricter or looser limits for particular sites. <code>example.com</code> covers its subdomains too; add a path like <code>github.com/my-org</code> to narrow it. The most specific rule wins.</p>
      <div class="rows" id="rules" data-empty="No site rules yet."></div>
      <button type="button" class="add" id="add-rule">+ Add site rule</button>
    </section>

    <section aria-labelledby="h-hidden">
      <h2 id="h-hidden">Hide on these sites</h2>
      <p>The pill never appears here. Same pattern format as site rules.</p>
      <div class="rows" id="hidden" data-empty="The pill shows on every site."></div>
      <button type="button" class="add" id="add-hidden">+ Add site</button>
    </section>

    <section aria-labelledby="h-pos">
      <h2 id="h-pos">Pill position</h2>
      <p>Which corner of the page the pill sits in. You can also drag the pill on any page; it snaps to the nearest corner and remembers it for that site.</p>
      <div class="positions" role="radiogroup" aria-labelledby="h-pos" id="positions"></div>
      <p class="corner-info" id="corner-info" hidden>
        <span id="corner-count"></span>
        <button type="button" id="forget-corners">Forget them</button>
      </p>
    </section>

    <footer>
      <span id="status" role="status" aria-live="polite"></span>
      <button type="button" id="reset">Reset to defaults</button>
    </footer>
  </main>
`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const defAgeing = $<HTMLInputElement>('def-ageing');
const defStale = $<HTMLInputElement>('def-stale');
const rulesEl = $('rules');
const hiddenEl = $('hidden');
const positionsEl = $('positions');
const statusEl = $('status');

let position: PillPosition = DEFAULT_SETTINGS.position;

// --- building rows ----------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  attrs: Record<string, string> = {},
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

function numberInput(value: number, label: string): HTMLInputElement {
  return el(
    'input',
    { type: 'number', min: '1', step: '1', value: String(value), className: 'num' },
    { 'aria-label': label, inputmode: 'numeric' },
  );
}

function removeButton(row: HTMLElement, what: string): HTMLButtonElement {
  const btn = el('button', { type: 'button', className: 'remove', textContent: '×' }, { 'aria-label': `Remove ${what}` });
  btn.addEventListener('click', () => {
    row.remove();
    onChange();
  });
  return btn;
}

function addRuleRow(pattern = '', ageing = 1, stale = 5, focus = false): void {
  const row = el('div', { className: 'row rule' });
  const p = el('input', { type: 'text', value: pattern, className: 'pattern', placeholder: 'e.g. tradingview.com' }, { 'aria-label': 'Site', spellcheck: 'false' });
  const a = numberInput(ageing, 'Amber after, minutes');
  const s = numberInput(stale, 'Red after, minutes');
  // The two times wrap as one unit on narrow screens, next to the remove button.
  const limits = el('span', { className: 'limits' });
  limits.append(
    el('i', { className: 'dot ageing' }),
    a,
    el('i', { className: 'dot stale' }),
    s,
    el('span', { className: 'hint', textContent: 'min' }),
  );
  row.append(p, limits, removeButton(row, 'site rule'), el('p', { className: 'err' }, { role: 'alert' }));
  p.addEventListener('blur', () => {
    row.dataset.touched = '1';
    onChange();
  });
  rulesEl.append(row);
  if (focus) p.focus();
}

function addHiddenRow(pattern = '', focus = false): void {
  const row = el('div', { className: 'row blocked' });
  const p = el('input', { type: 'text', value: pattern, className: 'pattern', placeholder: 'e.g. mail.google.com' }, { 'aria-label': 'Site to hide on', spellcheck: 'false' });
  row.append(p, removeButton(row, 'hidden site'), el('p', { className: 'err' }, { role: 'alert' }));
  p.addEventListener('blur', () => {
    row.dataset.touched = '1';
    onChange();
  });
  hiddenEl.append(row);
  if (focus) p.focus();
}

function buildPositions(): void {
  for (const pos of PILL_POSITIONS) {
    const input = el('input', { type: 'radio', name: 'position', value: pos });
    input.addEventListener('change', () => {
      position = pos;
      onChange();
    });
    const label = el('label');
    label.append(input, el('span', { className: 'screen' }, { 'data-pos': pos }), el('span', { textContent: POSITION_LABELS[pos] }));
    positionsEl.append(label);
  }
}

// --- reading + validating the form -----------------------------------------

const toNum = (input: HTMLInputElement) => (input.value.trim() === '' ? NaN : Number(input.value));

function mark(input: HTMLInputElement, bad: boolean): void {
  if (bad) input.setAttribute('aria-invalid', 'true');
  else input.removeAttribute('aria-invalid');
}

/**
 * A just-added row whose site box is still empty and hasn't been left yet:
 * not an error, just not saved. It turns red only once the user moves on.
 */
function isUntouchedBlank(row: HTMLElement, pattern: HTMLInputElement): boolean {
  if (pattern.value.trim() !== '' || row.dataset.touched === '1') return false;
  mark(pattern, false);
  row.querySelector('.err')!.textContent = '';
  return true;
}

/** Validate every field, show messages, and return settings if all are valid. */
function readForm(): Settings | null {
  let ok = true;

  // Defaults
  const da = toNum(defAgeing);
  const ds = toNum(defStale);
  const defErr = thresholdError(da, ds);
  $('def-err').textContent = defErr ?? '';
  mark(defAgeing, defErr !== null && /Amber|later/.test(defErr));
  mark(defStale, defErr !== null && /Red/.test(defErr));
  $('def-ageing-hint').textContent = Number.isInteger(da) && da > 0 ? `= ${formatMinutes(da)}` : '';
  $('def-stale-hint').textContent = Number.isInteger(ds) && ds > 0 ? `= ${formatMinutes(ds)}` : '';
  if (defErr) ok = false;

  // Site rules
  const seen = new Set<string>();
  const siteRules = [...rulesEl.querySelectorAll<HTMLElement>('.rule')].flatMap((row) => {
    const [p, a, s] = row.querySelectorAll('input');
    const pattern = p!.value;
    if (isUntouchedBlank(row, p!)) return [];
    const ageing = toNum(a!);
    const stale = toNum(s!);
    const norm = normalisePattern(pattern);
    const pErr = patternError(pattern) ?? (seen.has(norm) ? 'This site already has a rule above' : null);
    seen.add(norm);
    const tErr = thresholdError(ageing, stale);
    mark(p!, pErr !== null);
    mark(a!, tErr !== null && /Amber|later/.test(tErr));
    mark(s!, tErr !== null && /Red/.test(tErr));
    row.querySelector('.err')!.textContent = pErr ?? tErr ?? '';
    if (pErr || tErr) ok = false;
    return [{ pattern, ageingAfterMin: ageing, staleAfterMin: stale }];
  });

  // Hidden sites
  const blocklist = [...hiddenEl.querySelectorAll<HTMLElement>('.blocked')].flatMap((row) => {
    const p = row.querySelector('input')!;
    if (isUntouchedBlank(row, p)) return [];
    const err = patternError(p.value);
    mark(p, err !== null);
    row.querySelector('.err')!.textContent = err ?? '';
    if (err) ok = false;
    return [p.value];
  });

  if (!ok) return null;
  return normaliseSettings({
    defaults: { ageingAfterMin: da, staleAfterMin: ds },
    siteRules,
    blocklist,
    position,
  });
}

// --- saving -----------------------------------------------------------------

let saveTimer: number | undefined;

function setStatus(text: string, error = false): void {
  statusEl.textContent = text;
  statusEl.classList.toggle('error', error);
}

function onChange(): void {
  window.clearTimeout(saveTimer);
  const settings = readForm();
  if (!settings) {
    setStatus('Fix the highlighted fields to save.', true);
    return;
  }
  setStatus('Saving…');
  saveTimer = window.setTimeout(async () => {
    try {
      await saveSettings(settings);
      setStatus('All changes saved.');
    } catch (e) {
      // Most likely chrome.storage.sync's 8 KB-per-item quota (hundreds of rules).
      setStatus(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`, true);
    }
  }, 300);
}

function fill(settings: Settings): void {
  defAgeing.value = String(settings.defaults.ageingAfterMin);
  defStale.value = String(settings.defaults.staleAfterMin);
  rulesEl.replaceChildren();
  hiddenEl.replaceChildren();
  for (const r of settings.siteRules) addRuleRow(r.pattern, r.ageingAfterMin, r.staleAfterMin);
  for (const p of settings.blocklist) addHiddenRow(p);
  position = settings.position;
  for (const input of positionsEl.querySelectorAll<HTMLInputElement>('input')) {
    input.checked = input.value === position;
  }
  readForm(); // refresh hints
}

// --- wire up ----------------------------------------------------------------

buildPositions();
app.addEventListener('input', (e) => {
  if ((e.target as HTMLInputElement).type !== 'radio') onChange();
});
$('add-rule').addEventListener('click', () => {
  addRuleRow('', 1, 5, true);
  onChange();
});
$('add-hidden').addEventListener('click', () => {
  addHiddenRow('', true);
  onChange();
});
$('reset').addEventListener('click', () => {
  if (!confirm('Reset all thresholds, site rules and hidden sites to the defaults?')) return;
  fill(DEFAULT_SETTINGS);
  onChange();
});

loadSettings()
  .then(fill)
  .catch(() => fill(DEFAULT_SETTINGS));

async function showCornerInfo(): Promise<void> {
  const n = Object.keys(await loadSiteCorners().catch(() => ({}))).length;
  $('corner-info').hidden = n === 0;
  $('corner-count').textContent =
    n === 1
      ? '1 site has its own corner from dragging the pill.'
      : `${n} sites have their own corner from dragging the pill.`;
}
$('forget-corners').addEventListener('click', async () => {
  await clearSiteCorners();
  await showCornerInfo();
  setStatus('Per-site corners cleared.');
});
void showCornerInfo();
