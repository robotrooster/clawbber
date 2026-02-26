/**
 * Streaming-aware text pagination for Clawbber.
 *
 * Accumulates streamed text and re-paginates on each chunk.
 * Auto-follows the last page unless the user has scrolled away.
 * Detects [CHOICES]...[/CHOICES] blocks for interactive selection.
 */

import { getState, setState } from './state';

const CHARS_PER_PAGE = 350;
const CHOICES_RE = /\[CHOICES\]\s*\n([\s\S]*?)\n?\s*\[\/CHOICES\]\s*$/;

export function paginateText(text: string): string[] {
  if (!text) return [''];
  const pages: string[] = [];
  const words = text.split(/(\s+)/);
  let currentPage = '';

  for (const word of words) {
    if (currentPage.length + word.length > CHARS_PER_PAGE && currentPage.length > 0) {
      pages.push(currentPage.trim());
      currentPage = word;
    } else {
      currentPage += word;
    }
  }

  if (currentPage.trim()) {
    pages.push(currentPage.trim());
  }

  return pages.length ? pages : [''];
}

export function appendStreamChunk(chunk: string): void {
  const state = getState();
  const newText = state.responseText + chunk;
  const pages = paginateText(newText);
  const lastPage = pages.length - 1;

  setState({
    responseText: newText,
    responsePages: pages,
    currentPage: state.autoFollow ? lastPage : state.currentPage,
    hudMode: 'streaming',
    isStreaming: true,
  });
}

export function finishStream(): void {
  const state = getState();
  const match = state.responseText.match(CHOICES_RE);

  if (match) {
    // Strip the choices block from display text
    const displayText = state.responseText.replace(CHOICES_RE, '').trim();
    const choices = match[1]
      .split('\n')
      .map(s => s.trim())
      .filter(Boolean)
      .slice(0, 8); // max 8 choices (list can hold 20 but keep it usable)

    const pages = paginateText(displayText);

    setState({
      responseText: displayText,
      responsePages: pages,
      hudMode: 'done',
      isStreaming: false,
      pendingChoices: choices,
      screen: 'choices',
    });
  } else {
    const pages = paginateText(state.responseText);

    setState({
      responsePages: pages,
      hudMode: 'done',
      isStreaming: false,
      pendingChoices: [],
    });
  }
}

export function clearResponse(): void {
  setState({
    responseText: '',
    responsePages: [''],
    currentPage: 0,
    autoFollow: true,
    hudMode: 'idle',
    isStreaming: false,
    pendingChoices: [],
    statusMessage: '',
  });
}
