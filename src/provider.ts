/**
 * Provider abstraction for Clawbber.
 *
 * Shared conversation history, system message, SSE parser,
 * and active provider registry. Consumers import sendPrompt/clearHistory
 * from here — they don't need to know which provider is active.
 */

import { setState } from './state';
import { appendStreamChunk, finishStream } from './pagination';
import type { Agent } from './agents';

// ── Types ─────────────────────────────────────────────────────

export type ProviderType = 'openai' | 'anthropic' | 'openclaw';

export interface ChatProvider {
  readonly name: string;
  sendPrompt(text: string, agent: Agent): Promise<void>;
}

// ── System message (shared across all providers) ──────────────

export const SYSTEM_MESSAGE = {
  role: 'system' as const,
  content: `You are an AI assistant on smart glasses with a small display. Keep responses concise.

When it would be helpful to let the user choose between options, end your response with a choices block:

[CHOICES]
Option A
Option B
Option C
[/CHOICES]

Rules for choices:
- Max 8 options, keep each under 60 characters
- Only use when selection input genuinely helps (not for every response)
- The text before [CHOICES] should explain the question
- The user will tap to select and their choice will be sent back to you`,
};

// ── Conversation history (shared across providers) ────────────

const MAX_HISTORY = 20;
let history: Array<{ role: 'user' | 'assistant'; content: string }> = [];

export function pushUserMessage(text: string): void {
  history.push({ role: 'user', content: text });
  if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
}

export function pushAssistantMessage(text: string): void {
  history.push({ role: 'assistant', content: text });
  if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
}

export function getMessages(): Array<{ role: string; content: string }> {
  return [
    SYSTEM_MESSAGE,
    ...history.map(m => ({ role: m.role, content: m.content })),
  ];
}

export function clearHistory(): void {
  history = [];
}

// ── Shared SSE stream parser ──────────────────────────────────

const STREAM_TIMEOUT_MS = 45000;

/**
 * Parse an OpenAI-compatible SSE stream.
 * Calls appendStreamChunk for each delta and returns the full text.
 */
export async function parseSSEStream(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
  const decoder = new TextDecoder();
  let fullText = '';
  let buffer = '';
  let streamDone = false;
  let lastChunkTime = Date.now();

  while (!streamDone) {
    const timeSinceLastChunk = Date.now() - lastChunkTime;
    if (timeSinceLastChunk > STREAM_TIMEOUT_MS) {
      console.warn('Stream timeout');
      reader.cancel().catch(() => {});
      break;
    }

    const readPromise = reader.read();
    const timeoutPromise = new Promise<{ done: true; value: undefined }>(resolve =>
      setTimeout(() => resolve({ done: true, value: undefined }), STREAM_TIMEOUT_MS - timeSinceLastChunk + 100)
    );

    const { done, value } = await Promise.race([readPromise, timeoutPromise]);
    if (done && !value) {
      reader.cancel().catch(() => {});
      break;
    }
    if (done) break;

    lastChunkTime = Date.now();
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split('\n');
    buffer = lines.pop() || '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const data = line.slice(6).trim();

      if (data === '[DONE]') {
        streamDone = true;
        break;
      }

      try {
        const parsed = JSON.parse(data);
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) {
          fullText += delta;
          appendStreamChunk(delta);
        }
      } catch {
        // skip unparseable lines
      }
    }
  }

  return fullText;
}

// ── Active provider registry ──────────────────────────────────

let activeProvider: ChatProvider | null = null;

export function setProvider(provider: ChatProvider): void {
  activeProvider = provider;
}

export function isProviderReady(): boolean {
  return activeProvider !== null;
}

export async function sendPrompt(text: string, agent: Agent): Promise<void> {
  if (!activeProvider) {
    setState({ lastError: 'No AI provider configured', hudMode: 'idle' });
    return;
  }
  return activeProvider.sendPrompt(text, agent);
}
