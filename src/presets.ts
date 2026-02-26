/**
 * Quick preset definitions for Clawbber.
 * Defaults are provided but can be overridden from the phone UI.
 */

export interface Preset {
  name: string;
  prompt: string;
}

export const DEFAULT_PRESETS: Preset[] = [
  { name: 'Weather', prompt: "What's the current weather in my area?" },
  { name: 'Headlines', prompt: "What are today's top news headlines?" },
  { name: 'Summarize', prompt: 'Summarize the last thing we discussed in a few sentences.' },
  { name: 'Translate', prompt: 'Translate the following text to Spanish: ' },
  { name: 'Define', prompt: 'Define the following word or concept: ' },
  { name: 'Explain', prompt: "Explain this like I'm five: " },
];

let activePresets: Preset[] = [...DEFAULT_PRESETS];

export function getPresets(): Preset[] {
  return activePresets;
}

export function setPresets(presets: Preset[]): void {
  activePresets = presets;
}
