/**
 * OpenAI direct provider — calls OpenAI API with CORS, no server needed.
 * Uses gpt-4o for chat. Same API key works for Whisper voice input.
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

export function createOpenAIProvider(apiKey: string): ChatProvider {
  return {
    name: 'OpenAI',

    async sendPrompt(text: string, _agent: Agent): Promise<void> {
      pushUserMessage(text);
      const messages = getMessages();

      setState({ hudMode: 'streaming', isStreaming: true, statusMessage: '' });

      try {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: 'gpt-4o',
            messages,
            stream: true,
          }),
        });

        if (!res.ok) {
          const err = await res.text();
          setState({ lastError: `OpenAI ${res.status}: ${err.substring(0, 80)}`, hudMode: 'idle' });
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
        setState({ lastError: `OpenAI error: ${msg}`, hudMode: 'idle' });
      }
    },
  };
}
