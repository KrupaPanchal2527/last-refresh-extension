/**
 * Background service worker.
 *
 * Content scripts cannot see their own document's HTTP response headers, so we
 * record them here (Date, Age, Last-Modified, and whether Chrome served the
 * page from its cache) and hand them over when the content script asks.
 *
 * MV3 service workers are shut down when idle, so records go to
 * chrome.storage.session (memory-only, cleared when the browser closes) as well
 * as an in-memory map for the common case where the worker is still awake.
 */
import { summariseResponse, type DocumentResponse } from '../shared/freshness';
import {
  sameDocumentUrl,
  type ExtensionMessage,
  type GetDocumentResponseReply,
} from '../shared/messages';

const memory = new Map<number, DocumentResponse>();
const key = (tabId: number) => `resp:${tabId}`;

chrome.webRequest.onResponseStarted.addListener(
  (details) => {
    if (details.tabId < 0) return; // not tied to a tab (e.g. some prerenders)
    const record = summariseResponse(details.url, details.fromCache, details.responseHeaders);
    memory.set(details.tabId, record);
    void chrome.storage.session.set({ [key(details.tabId)]: record });
  },
  { urls: ['<all_urls>'], types: ['main_frame'] },
  ['responseHeaders'],
);

chrome.tabs.onRemoved.addListener((tabId) => {
  memory.delete(tabId);
  void chrome.storage.session.remove(key(tabId));
});

async function lookup(tabId: number): Promise<DocumentResponse | undefined> {
  const cached = memory.get(tabId);
  if (cached) return cached;
  const stored = await chrome.storage.session.get(key(tabId));
  return stored[key(tabId)] as DocumentResponse | undefined;
}

chrome.runtime.onMessage.addListener((msg: ExtensionMessage, sender, sendResponse) => {
  if (msg?.type !== 'getDocumentResponse') return false;
  const tabId = sender.tab?.id;
  const url = msg.documentUrl ?? sender.url;
  if (tabId === undefined || !url || sender.frameId !== 0) {
    sendResponse(null satisfies GetDocumentResponseReply);
    return false;
  }
  void lookup(tabId).then((record) => {
    // Only trust a record for this exact document; a stale record from the
    // previous page in the tab would give a wrong answer.
    const reply: GetDocumentResponseReply =
      record && sameDocumentUrl(record.url, url) ? record : null;
    sendResponse(reply);
  });
  return true; // keep the channel open for the async reply
});

/**
 * In-app (single-page app) navigation: pushState/replaceState and same-document
 * back/forward. Hash-only changes (#section) come through a different event,
 * onReferenceFragmentUpdated, which we deliberately ignore.
 */
chrome.webNavigation.onHistoryStateUpdated.addListener((details) => {
  if (details.frameId !== 0) return;
  const msg: ExtensionMessage = {
    type: 'spaNavigated',
    url: details.url,
    timeStamp: details.timeStamp,
  };
  // Fails harmlessly if the content script isn't running yet (URL changed
  // during page load) or can't run on this page.
  chrome.tabs.sendMessage(details.tabId, msg, { frameId: 0 }).catch(() => {});
});

chrome.action.onClicked.addListener(() => {
  void chrome.runtime.openOptionsPage();
});
