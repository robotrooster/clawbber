/**
 * Agent definitions for Clawbber.
 */

export interface Agent {
  id: string;
  name: string;
  shortName: string; // 3-4 chars for status bar
}

export const agents: Agent[] = [
  { id: 'general', name: 'General', shortName: 'GEN' },
  { id: 'coder', name: 'Coder', shortName: 'CODE' },
  { id: 'writer', name: 'Writer', shortName: 'WRIT' },
  { id: 'researcher', name: 'Researcher', shortName: 'RSCH' },
];

let currentIndex = 0;

export function getCurrentAgent(): Agent {
  return agents[currentIndex];
}

export function cycleAgent(): Agent {
  currentIndex = (currentIndex + 1) % agents.length;
  return agents[currentIndex];
}

export function setAgent(id: string): Agent | null {
  const idx = agents.findIndex(a => a.id === id);
  if (idx >= 0) {
    currentIndex = idx;
    return agents[idx];
  }
  return null;
}
