import type { StalenessLevel } from '../shared/freshness';
import { nearestCorner, type PillPosition } from '../shared/settings';

/** A custom tag name, so site selectors like `div { ... }` never match the host. */
const HOST_TAG = 'last-refresh-pill';

/** Pointer movement (px) before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD = 4;

const STYLES = /* css */ `
  /* !important inside the shadow root beats even the page's !important rules. */
  :host {
    all: initial !important;
    position: fixed !important;
    z-index: 2147483647 !important;
    display: block !important;
  }
  :host([data-pos="bottom-right"]) { right: 12px !important; bottom: 12px !important; }
  :host([data-pos="bottom-left"])  { left: 12px !important;  bottom: 12px !important; }
  :host([data-pos="top-right"])    { right: 12px !important; top: 12px !important; }
  :host([data-pos="top-left"])     { left: 12px !important;  top: 12px !important; }
  /* While dragging, follow the pointer (custom properties set on the host). */
  :host([data-pos="dragging"]) { left: var(--lr-x) !important; top: var(--lr-y) !important; }
  :host([hidden]) { display: none !important; }
  @media print { :host { display: none !important; } }

  .pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px 4px 8px;
    border-radius: 999px;
    background: rgba(24, 24, 27, 0.88);
    color: #fafafa;
    font: 500 12px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    letter-spacing: 0.01em;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    white-space: nowrap;
    opacity: 0.85;
    transition: opacity 120ms ease;
    touch-action: none;
  }
  .pill:hover, .pill.dragging, .pill.undo { opacity: 1; }
  .pill.dragging { cursor: grabbing; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35); }
  .pill.minimised { padding: 6px; }
  .pill.minimised .label, .pill.minimised .close { display: none; }

  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex: none;
  }
  .fresh  .dot { background: #22c55e; }
  .ageing .dot { background: #f59e0b; }
  .stale  .dot { background: #ef4444; }
  .stale { background: rgba(127, 29, 29, 0.92); }

  /* Hide-on-this-site button: takes no space until hovered. */
  button {
    all: unset;
    cursor: pointer;
    color: #a1a1aa;
    font: inherit;
    line-height: 1;
  }
  button:hover { color: #fafafa; }
  button:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; border-radius: 4px; }
  .close { display: none; padding: 0 0 0 2px; font-size: 14px; }
  .pill:hover .close, .close:focus-visible { display: inline; }
  .pill.dragging .close, .pill.undo .close { display: none; }

  .undo-btn { display: none; color: #93c5fd; text-decoration: underline; }
  .pill.undo .undo-btn { display: inline; }
  .pill.undo .dot { display: none; }

  @keyframes nudge {
    0%, 100% { transform: scale(1); }
    25%, 75% { transform: scale(1.12); }
    50% { transform: scale(1); }
  }
  .nudge { animation: nudge 900ms ease-in-out; opacity: 1; }

  @media (prefers-reduced-motion: reduce) {
    .pill { transition: none; }
    .nudge { animation: none; }
  }
`;

export interface PillCallbacks {
  /** The user dragged the pill and dropped it nearest this corner. */
  onCornerChosen(corner: PillPosition): void;
  /** The user clicked × ("hide on this site"); absent where that makes no sense. */
  onHideRequested?(): void;
}

export interface PillView {
  update(label: string, level: StalenessLevel, tooltip: string): void;
  setHidden(hidden: boolean): void;
  setPosition(position: PillPosition): void;
  /**
   * Replace the label with "{message} · Undo" until `done` is called.
   * Normal updates are held back meanwhile and shown again afterwards.
   */
  showUndo(message: string, onUndo: () => void): { done(): void };
}

/**
 * Mounts the pill inside a closed Shadow DOM so the page's CSS cannot restyle
 * it and our CSS cannot leak into the page. It is attached to <html> rather
 * than <body> so it survives apps that replace document.body.
 */
export function mountPill(callbacks: PillCallbacks): PillView {
  document.querySelector(HOST_TAG)?.remove(); // e.g. after the extension reloads

  const host = document.createElement(HOST_TAG);
  host.dataset.pos = 'bottom-right';
  host.hidden = true; // shown once settings are loaded, so it never flashes
  const root = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = STYLES;

  const pill = document.createElement('div');
  pill.className = 'pill fresh';
  pill.setAttribute('role', 'status');

  const dot = document.createElement('span');
  dot.className = 'dot';
  const label = document.createElement('span');
  label.className = 'label';
  const undoBtn = document.createElement('button');
  undoBtn.className = 'undo-btn';
  undoBtn.textContent = 'Undo';
  pill.append(dot, label, undoBtn);

  if (callbacks.onHideRequested) {
    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = '×';
    close.title = 'Hide on this site (undo in Last Refresh settings)';
    close.setAttribute('aria-label', 'Hide on this site');
    // Stop the press from starting a drag or toggling minimise.
    close.addEventListener('pointerdown', (e) => e.stopPropagation());
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onHideRequested?.();
    });
    pill.append(close);
  }

  root.append(style, pill);
  document.documentElement.append(host);

  // --- click to minimise, drag to move -------------------------------------

  let press: { x: number; y: number; dx: number; dy: number; dragging: boolean } | null = null;
  let corner: PillPosition = 'bottom-right';

  pill.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pill.classList.contains('undo')) return;
    const rect = host.getBoundingClientRect();
    press = { x: e.clientX, y: e.clientY, dx: e.clientX - rect.left, dy: e.clientY - rect.top, dragging: false };
    pill.setPointerCapture(e.pointerId);
  });

  pill.addEventListener('pointermove', (e) => {
    if (!press) return;
    if (!press.dragging) {
      if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_THRESHOLD) return;
      press.dragging = true;
      pill.classList.add('dragging');
      host.dataset.pos = 'dragging';
    }
    const rect = host.getBoundingClientRect();
    const x = Math.min(Math.max(0, e.clientX - press.dx), window.innerWidth - rect.width);
    const y = Math.min(Math.max(0, e.clientY - press.dy), window.innerHeight - rect.height);
    host.style.setProperty('--lr-x', `${x}px`);
    host.style.setProperty('--lr-y', `${y}px`);
  });

  const endPress = (e: PointerEvent, cancelled: boolean) => {
    if (!press) return;
    const wasDragging = press.dragging;
    press = null;
    if (pill.hasPointerCapture(e.pointerId)) pill.releasePointerCapture(e.pointerId);
    if (!wasDragging) {
      if (!cancelled) pill.classList.toggle('minimised');
      return;
    }
    pill.classList.remove('dragging');
    const rect = host.getBoundingClientRect();
    corner = nearestCorner(
      rect.left + rect.width / 2,
      rect.top + rect.height / 2,
      window.innerWidth,
      window.innerHeight,
    );
    host.dataset.pos = corner;
    host.style.removeProperty('--lr-x');
    host.style.removeProperty('--lr-y');
    callbacks.onCornerChosen(corner);
  };
  pill.addEventListener('pointerup', (e) => endPress(e, false));
  pill.addEventListener('pointercancel', (e) => endPress(e, true));

  // --- state ------------------------------------------------------------------

  let lastLevel: StalenessLevel | undefined;
  let held: { text: string; tooltip: string } | null = null;
  let undoing = false;

  function show(text: string, tooltip: string): void {
    label.textContent = text;
    pill.title = tooltip;
    pill.setAttribute('aria-label', text);
  }

  return {
    update(text, level, tooltip) {
      pill.classList.remove('fresh', 'ageing', 'stale');
      pill.classList.add(level);
      if (undoing) held = { text, tooltip };
      else show(text, tooltip);

      // The page just went stale while the user had the pill minimised: show
      // the full label again and nudge, so the warning isn't missed. The user
      // can minimise it again; it won't re-expand until the page goes stale
      // anew (e.g. after an in-app navigation resets it).
      if (level === 'stale' && lastLevel !== undefined && lastLevel !== 'stale') {
        pill.classList.remove('minimised');
        pill.classList.remove('nudge');
        void pill.offsetWidth; // restart the animation
        pill.classList.add('nudge');
      }
      lastLevel = level;
    },
    setHidden(hidden) {
      host.hidden = hidden;
    },
    setPosition(position) {
      corner = position;
      if (!press?.dragging) host.dataset.pos = position;
    },
    showUndo(message, onUndo) {
      held = { text: label.textContent ?? '', tooltip: pill.title };
      undoing = true;
      pill.classList.remove('minimised');
      pill.classList.add('undo');
      show(`${message} ·`, '');
      const handler = (e: MouseEvent) => {
        e.stopPropagation();
        onUndo();
      };
      undoBtn.addEventListener('click', handler, { once: true });
      return {
        done() {
          undoBtn.removeEventListener('click', handler);
          undoing = false;
          pill.classList.remove('undo');
          if (held) show(held.text, held.tooltip);
          held = null;
        },
      };
    },
  };
}
