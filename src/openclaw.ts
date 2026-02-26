/**
 * OpenClaw provider — calls /v1/chat/completions.
 *
 * When a proxyUrl is provided, requests go through the Clawbber proxy server
 * (which adds auth and avoids CORS issues). Without a proxyUrl, falls back to
 * same-origin /v1/ (for dev mode or when served from the proxy).
 */

import { setState } from './state';
import { finishStream } from './pagination';
import type { Agent } from './agents';
import {
  type ChatProvider,
  getMessages,
  pushUserMessage,
  pushAssistantMessage,
  parseSSEStream,
} from './provider';

export function createOpenClawProvider(proxyUrl?: string, token?: string): ChatProvider {
  // Normalize: strip trailing slash
  const baseUrl = proxyUrl ? proxyUrl.replace(/\/+$/, '') : '';

  return {
    name: 'OpenClaw',

    async sendPrompt(text: string, agent: Agent): Promise<void> {
      pushUserMessage(text);
      const messages = getMessages();

      setState({ hudMode: 'streaming', isStreaming: true, statusMessage: '' });

      try {
        const url = `${baseUrl}/v1/chat/completions`;
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'x-openclaw-agent-id': agent.id === 'general' ? 'main' : agent.id,
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: 'openclaw',
            messages,
            stream: true,
          }),
        });

        if (!res.ok) {
          const err = await res.text();
          setState({ lastError: `OpenClaw ${res.status}: ${err.substring(0, 80)}`, hudMode: 'idle' });
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) {
          setState({ lastError: 'No response stream', hudMode: 'idle' });
          return;
        }

        const fullText = await parseSSEStream(reader);

        if (fullText) {
          pushAssistantMessage(fullText);
        }

        finishStream();

      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setState({ lastError: `OpenClaw error: ${msg}`, hudMode: 'idle' });
      }
    },
  };
}
