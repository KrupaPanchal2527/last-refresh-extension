import type { DocumentResponse } from './freshness';

/** Content script -> background: "what do you know about my document's response?" */
export interface GetDocumentResponse {
  type: 'getDocumentResponse';
  /**
   * The URL the document was originally loaded from (navigation entry name).
   * The app may have changed location.href since then with pushState.
   */
  documentUrl?: string;
}

/** Background -> content script: the page changed URL without reloading. */
export interface SpaNavigated {
  type: 'spaNavigated';
  url: string;
  /** Epoch ms when Chrome saw the URL change. */
  timeStamp: number;
}

export type ExtensionMessage = GetDocumentResponse | SpaNavigated;

export type GetDocumentResponseReply = DocumentResponse | null;

/** Compare URLs ignoring the #fragment, which never reaches the server. */
export function sameDocumentUrl(a: string, b: string): boolean {
  return a.split('#')[0] === b.split('#')[0];
}
