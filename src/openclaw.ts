/**
 * OpenClaw provider — calls via /proxy/ route on the Clawbber proxy server.
 *
 * The client sends the OpenClaw URL and token from phone settings.
 * The proxy server forwards the request, bypassing CORS.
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

export function createOpenClawProvider(url: string, token: string): ChatProvider {
  return {
    name: 'OpenClaw',

    async sendPrompt(text: string, agent: Agent): Promise<void> {
      pushUserMessage(text);
      const messages = getMessages();

      setState({ hudMode: 'streaming', isStreaming: true, statusMessage: '' });

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Target-URL': url,
          'x-openclaw-agent-id': agent.id === 'general' ? 'main' : agent.id,
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const res = await fetch('/proxy/v1/chat/completions', {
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
