/**
 * Quick preset definitions for Clawbber.
 */

export interface Preset {
  id: string;
  name: string;
  prompt: string;
}

export const presets: Preset[] = [
  { id: 'weather', name: 'Weather', prompt: "What's the current weather in my area?" },
  { id: 'headlines', name: 'Headlines', prompt: "What are today's top news headlines?" },
  { id: 'summarize', name: 'Summarize', prompt: 'Summarize the last thing we discussed in a few sentences.' },
  { id: 'translate', name: 'Translate', prompt: 'Translate the following text to Spanish: ' },
  { id: 'define', name: 'Define', prompt: 'Define the following word or concept: ' },
  { id: 'explain', name: 'Explain', prompt: 'Explain this like I\'m five: ' },
  { id: 'brainstorm', name: 'Brainstorm', prompt: 'Give me 5 creative ideas for: ' },
  { id: 'pros-cons', name: 'Pros & Cons', prompt: 'List the pros and cons of: ' },
];
