/**
 * OpenClaw provider — calls /v1/chat/completions via same-origin proxy.
 *
 * All requests go to same-origin /v1/ — the Clawbber proxy server handles
 * forwarding to OpenClaw with auth. This avoids CORS issues in the WebView.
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

export function createOpenClawProvider(): ChatProvider {
  return {
    name: 'OpenClaw',

    async sendPrompt(text: string, agent: Agent): Promise<void> {
      pushUserMessage(text);
      const messages = getMessages();

      setState({ hudMode: 'streaming', isStreaming: true, statusMessage: '' });

      try {
        const res = await fetch('/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-openclaw-agent-id': agent.id === 'general' ? 'main' : agent.id,
          },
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
