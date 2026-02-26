/**
 * Anthropic Claude provider — calls /anthropic/v1/messages via proxy server.
 *
 * The WebView can't call api.anthropic.com directly (no CORS), so requests
 * go through the Clawbber proxy which forwards them. The API key is sent
 * in the x-api-key header and passed through by the proxy.
 *
 * Uses Claude Sonnet 4.6 by default.
 */

import { setState } from './state';
import { appendStreamChunk, finishStream } from './pagination';
import type { Agent } from './agents';
import {
  type ChatProvider,
  SYSTEM_MESSAGE,
  getMessages,
  pushUserMessage,
  pushAssistantMessage,
} from './provider';

const MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 1024;
const STREAM_TIMEOUT_MS = 45000;

export function createAnthropicProvider(apiKey: string): ChatProvider {
  return {
    name: 'Anthropic',

    async sendPrompt(text: string, _agent: Agent): Promise<void> {
      pushUserMessage(text);
      const messages = getMessages();

      // Anthropic uses a separate system param, not a system message in the array
      const systemText = SYSTEM_MESSAGE.content;
      const chatMessages = messages
        .filter(m => m.role !== 'system')
        .map(m => ({ role: m.role, content: m.content }));

      setState({ hudMode: 'streaming', isStreaming: true, statusMessage: '' });

      try {
        const res = await fetch('/proxy/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Target-URL': 'https://api.anthropic.com',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: MODEL,
            system: systemText,
            messages: chatMessages,
            max_tokens: MAX_TOKENS,
            stream: true,
          }),
        });

        if (!res.ok) {
          const err = await res.text();
          setState({ lastError: `Claude ${res.status}: ${err.substring(0, 80)}`, hudMode: 'idle' });
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          setState({ lastError: 'No response stream', hudMode: 'idle' });
          return;
        }

        const fullText = await parseAnthropicStream(reader);

        if (fullText) {
          pushAssistantMessage(fullText);
        }

        finishStream();

      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setState({ lastError: `Claude error: ${msg}`, hudMode: 'idle' });
      }
    },
  };
}

/**
 * Parse Anthropic SSE stream.
 *
 * Anthropic uses typed events:
 *   event: content_block_delta
 *   data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hello"}}
 *
 *   event: message_stop
 *   data: {"type":"message_stop"}
 */
async function parseAnthropicStream(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string> {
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
      if (!data) continue;

      try {
        const parsed = JSON.parse(data);

        if (parsed.type === 'content_block_delta' && parsed.delta?.type === 'text_delta') {
          const text = parsed.delta.text;
          if (text) {
            fullText += text;
            appendStreamChunk(text);
          }
        } else if (parsed.type === 'message_stop') {
          streamDone = true;
          break;
        } else if (parsed.type === 'error') {
          const errMsg = parsed.error?.message || 'Unknown error';
          setState({ lastError: `Claude: ${errMsg}`, hudMode: 'idle' });
          streamDone = true;
          break;
        }
      } catch {
        // skip unparseable lines
      }
    }
  }

  return fullText;
}
