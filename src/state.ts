/**
 * Centralized state store with pub/sub for Clawbber.
 */

import type { Agent } from './agents';
import type { ProviderType } from './provider';

export type Screen = 'hud' | 'presets' | 'choices';
export type ConnectionStatus = 'unconfigured' | 'ready' | 'error';
export type HudMode = 'idle' | 'recording' | 'thinking' | 'streaming' | 'done';

export interface AppState {
  screen: Screen;
  connection: ConnectionStatus;
  providerType: ProviderType;

  // HUD state
  hudMode: HudMode;
  currentAgent: Agent;

  // Recording
  isRecording: boolean;
  recordingDuration: number;

  // Response / streaming
  responseText: string;
  responsePages: string[];
  currentPage: number;
  autoFollow: boolean;
  isStreaming: boolean;

  // Choices (AI-driven multiple choice)
  pendingChoices: string[];

  // Status
  statusMessage: string;
  lastError: string | null;
}

let state: AppState;
let listeners: Array<(state: AppState) => void> = [];
let renderPending = false;

export function initState(defaultAgent: Agent): void {
  state = {
    screen: 'hud',
    connection: 'unconfigured',
    providerType: 'openai',
    hudMode: 'idle',
    currentAgent: defaultAgent,
    isRecording: false,
    recordingDuration: 0,
    responseText: '',
    responsePages: [''],
    currentPage: 0,
    autoFollow: true,
    isStreaming: false,
    pendingChoices: [],
    statusMessage: '',
    lastError: null,
  };
}

export function getState(): AppState {
  return state;
}

export function setState(partial: Partial<AppState>): void {
  state = { ...state, ...partial };

  if (!renderPending) {
    renderPending = true;
    queueMicrotask(() => {
      renderPending = false;
      listeners.forEach(fn => fn(state));
    });
  }
}

export function subscribe(fn: (state: AppState) => void): () => void {
  listeners.push(fn);
  return () => {
    listeners = listeners.filter(l => l !== fn);
  };
}

export function nextPage(): boolean {
  if (state.currentPage < state.responsePages.length - 1) {
    setState({ currentPage: state.currentPage + 1, autoFollow: false });
    return true;
  }
  return false;
}

export function prevPage(): boolean {
  if (state.currentPage > 0) {
    setState({ currentPage: state.currentPage - 1, autoFollow: false });
    return true;
  }
  return false;
}
