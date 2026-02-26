/**
 * Clawbber - AI-Powered HUD for G2 Smart Glasses
 *
 * Voice input -> Whisper transcription -> AI -> streamed responses
 * paginated on a 3-zone HUD.
 *
 * Supports multiple AI providers:
 * - OpenAI Direct (no server needed, uses gpt-4o)
 * - OpenClaw (needs proxy server)
 */

import {
  waitForEvenAppBridge,
  normalizeEventType,
  OsEventTypeList,
  createScrollThrottle,
  type EvenAppBridge,
  type EvenHubEvent,
} from '@even/g2-lib';

import { initState, getState, setState, nextPage, prevPage, subscribe } from './state';
import { initAudio, startRecording, stopRecording, processAudioEvent } from './audio';
import { clearResponse } from './pagination';
import { initDisplay, createHUD, rebuildHUD, showPresetList, showChoicesList, render } from './display';
import { getCurrentAgent } from './agents';
import { presets } from './presets';
import { sendPrompt, clearHistory, setProvider, isProviderReady, type ProviderType } from './provider';
import { createOpenAIProvider } from './openai-provider';
import { createOpenClawProvider } from './openclaw';
import { setWhisperKey, isWhisperReady } from './whisper';

const scrollThrottle = createScrollThrottle(300);

let bridge: EvenAppBridge;

// ── Phone UI ──────────────────────────────────────────────────

const phoneLog: string[] = [];

function log(msg: string): void {
  const ts = new Date().toLocaleTimeString('en', { hour12: false });
  phoneLog.push(`[${ts}] ${msg}`);
  if (phoneLog.length > 50) phoneLog.shift();
  const el = document.getElementById('log');
  if (el) {
    el.textContent = phoneLog.join('\n');
    el.scrollTop = el.scrollHeight;
  }
  console.log(msg);
}

function updatePhoneUI(): void {
  const state = getState();

  const dot = document.getElementById('dot');
  if (dot) {
    dot.className = 'dot ' + ({
      unconfigured: 'dot-off',
      ready: 'dot-on',
      error: 'dot-err',
    }[state.connection]);
  }

  const statusEl = document.getElementById('status-text');
  if (statusEl) {
    let text = ({
      unconfigured: 'Not configured',
      ready: 'Ready',
      error: 'Error',
    }[state.connection]);
    if (state.lastError) {
      text += ` - ${state.lastError}`;
    }
    statusEl.textContent = text;
  }

  const agentEl = document.getElementById('agent-text');
  if (agentEl) {
    let agentLine = `Provider: ${state.providerType === 'openai' ? 'OpenAI' : 'OpenClaw'}`;
    if (state.hudMode !== 'idle') {
      agentLine += ` | ${state.hudMode}`;
    }
    agentEl.textContent = agentLine;
  }
}

async function getStorage(key: string): Promise<string | null> {
  if (bridge) {
    try {
      const result = await bridge.getLocalStorage(key);
      if (result) return result;
    } catch {}
  }
  return localStorage.getItem(key);
}

async function setStorage(key: string, value: string): Promise<void> {
  if (bridge) {
    try {
      await bridge.setLocalStorage(key, value);
    } catch {}
  }
  localStorage.setItem(key, value);
}

function updateFieldVisibility(): void {
  const providerSelect = document.getElementById('provider-select') as HTMLSelectElement;
  const openclawFields = document.getElementById('openclaw-fields');
  const keyHelp = document.getElementById('key-help');

  if (!providerSelect) return;

  const isOpenAI = providerSelect.value === 'openai';
  if (openclawFields) openclawFields.style.display = isOpenAI ? 'none' : 'block';
  if (keyHelp) keyHelp.textContent = isOpenAI
    ? 'Used for both AI chat (GPT-4o) and voice input (Whisper).'
    : 'Optional — only needed for voice input (Whisper).';
}

function applyConfig(providerType: ProviderType, openaiKey: string, openclawUrl?: string, openclawToken?: string): void {
  clearHistory();

  if (providerType === 'openai') {
    if (openaiKey) {
      setProvider(createOpenAIProvider(openaiKey));
      setWhisperKey(openaiKey); // same key for voice
      setState({ connection: 'ready', providerType: 'openai', lastError: null });
      log(`Provider: OpenAI Direct`);
    } else {
      setState({ connection: 'unconfigured', providerType: 'openai' });
    }
  } else {
    if (openclawUrl) {
      setProvider(createOpenClawProvider(openclawUrl, openclawToken));
      setState({ connection: 'ready', providerType: 'openclaw', lastError: null });
      log(`Provider: OpenClaw`);
    } else {
      // Fallback: same-origin proxy (legacy/dev mode)
      setProvider(createOpenClawProvider());
      setState({ connection: 'ready', providerType: 'openclaw', lastError: null });
      log(`Provider: OpenClaw (proxy)`);
    }
    if (openaiKey) {
      setWhisperKey(openaiKey); // voice still needs OpenAI key
    }
    if (!isWhisperReady()) {
      log('No OpenAI key — voice disabled, presets still work');
    }
  }
}

function setupPhoneUI(): void {
  const providerSelect = document.getElementById('provider-select') as HTMLSelectElement;
  const btnSave = document.getElementById('btn-save') as HTMLButtonElement;

  if (!providerSelect || !btnSave) return;

  providerSelect.addEventListener('change', updateFieldVisibility);
  updateFieldVisibility();

  btnSave.addEventListener('click', async () => {
    const providerType = providerSelect.value as ProviderType;
    const openaiKeyInput = document.getElementById('openai-key') as HTMLInputElement;
    const openclawUrlInput = document.getElementById('openclaw-url') as HTMLInputElement;
    const openclawTokenInput = document.getElementById('openclaw-token') as HTMLInputElement;
    const openaiKey = openaiKeyInput?.value.trim() || '';
    const openclawUrl = openclawUrlInput?.value.trim() || '';
    const openclawToken = openclawTokenInput?.value.trim() || '';

    await setStorage('clawbber_provider', providerType);
    if (openaiKey) await setStorage('clawbber_openai_key', openaiKey);
    if (openclawUrl) await setStorage('clawbber_openclaw_url', openclawUrl);
    if (openclawToken) await setStorage('clawbber_openclaw_token', openclawToken);

    applyConfig(providerType, openaiKey, openclawUrl, openclawToken);
    log('Config saved');
  });
}

async function loadSavedConfig(): Promise<void> {
  const [providerType, openaiKey, openclawUrl, openclawToken] = await Promise.all([
    getStorage('clawbber_provider'),
    getStorage('clawbber_openai_key'),
    getStorage('clawbber_openclaw_url'),
    getStorage('clawbber_openclaw_token'),
  ]);

  const pt = (providerType === 'openclaw' ? 'openclaw' : 'openai') as ProviderType;

  // Populate phone UI
  const providerSelect = document.getElementById('provider-select') as HTMLSelectElement;
  const openaiKeyInput = document.getElementById('openai-key') as HTMLInputElement;
  const openclawUrlInput = document.getElementById('openclaw-url') as HTMLInputElement;
  const openclawTokenInput = document.getElementById('openclaw-token') as HTMLInputElement;

  if (providerSelect) providerSelect.value = pt;
  if (openaiKey && openaiKeyInput) openaiKeyInput.value = openaiKey;
  if (openclawUrl && openclawUrlInput) openclawUrlInput.value = openclawUrl;
  if (openclawToken && openclawTokenInput) openclawTokenInput.value = openclawToken;
  updateFieldVisibility();

  applyConfig(pt, openaiKey || '', openclawUrl || '', openclawToken || '');
}

// ── Helpers ───────────────────────────────────────────────────

function canRecord(): boolean {
  return isWhisperReady() && isProviderReady();
}

// ── Event Handlers ────────────────────────────────────────────

function handleTap(): void {
  const state = getState();
  log(`TAP [${state.hudMode}]`);

  switch (state.screen) {
    case 'hud':
      if (state.hudMode === 'recording') {
        stopRecording();
      } else if (state.hudMode === 'done' || state.hudMode === 'streaming' || state.hudMode === 'idle') {
        if (canRecord()) {
          clearResponse();
          startRecording();
        } else if (!isProviderReady()) {
          setState({ statusMessage: 'Set up provider on phone' });
          setTimeout(() => {
            if (getState().statusMessage === 'Set up provider on phone') {
              setState({ statusMessage: '' });
            }
          }, 2000);
        } else {
          setState({ statusMessage: 'Set OpenAI key for voice' });
          setTimeout(() => {
            if (getState().statusMessage === 'Set OpenAI key for voice') {
              setState({ statusMessage: '' });
            }
          }, 2000);
        }
      }
      break;

    case 'presets':
    case 'choices':
      break;
  }
}

function handleDoubleTap(): void {
  const state = getState();
  log(`2xTAP [${state.hudMode}]`);

  switch (state.screen) {
    case 'hud':
      if (state.hudMode === 'recording') {
        stopRecording();
        setState({ hudMode: 'idle', statusMessage: 'Cancelled' });
        setTimeout(() => {
          if (getState().statusMessage === 'Cancelled') {
            setState({ statusMessage: '' });
          }
        }, 1500);
      } else {
        try {
          bridge.shutDownPageContainer(1);
        } catch {
          try {
            (bridge as any).callEvenApp('shutDownPageContainer', { exitMode: 1 });
          } catch (e) {
            log(`Exit failed: ${e}`);
          }
        }
      }
      break;

    case 'presets':
    case 'choices':
      setState({ screen: 'hud', pendingChoices: [] });
      rebuildHUD();
      break;
  }
}

function handleScroll(direction: 'up' | 'down'): void {
  const state = getState();
  log(`SCROLL ${direction}`);

  if (state.screen === 'presets') return;

  if (state.screen === 'hud') {
    if (state.hudMode === 'done' || state.hudMode === 'streaming') {
      if (direction === 'down') nextPage();
      else prevPage();
    } else if (state.hudMode === 'idle' && direction === 'down' && isProviderReady()) {
      setState({ screen: 'presets' });
      showPresetList(presets);
    }
  }
}

function handleListSelect(itemIndex: number | undefined, itemName: string | undefined): void {
  const screen = getState().screen;

  const resolveIndex = (items: { name: string }[] | string[]): number => {
    if (itemIndex !== undefined) return itemIndex;
    if (itemName !== undefined) {
      const found = typeof items[0] === 'string'
        ? (items as string[]).findIndex(c => c === itemName)
        : (items as { name: string }[]).findIndex(p => p.name === itemName);
      if (found >= 0) return found;
    }
    return 0;
  };

  if (screen === 'presets') {
    const idx = resolveIndex(presets);
    log(`PRESET ${idx}: ${itemName ?? presets[idx]?.name}`);
    if (idx >= 0 && idx < presets.length) {
      const preset = presets[idx];
      clearResponse();
      setState({ hudMode: 'thinking', screen: 'hud', statusMessage: 'Thinking...' });
      rebuildHUD();
      const state = getState();
      sendPrompt(preset.prompt, state.currentAgent);
    }
  } else if (screen === 'choices') {
    const choices = getState().pendingChoices;
    const idx = resolveIndex(choices);
    log(`CHOICE ${idx}: ${itemName ?? choices[idx]}`);
    if (idx >= 0 && idx < choices.length) {
      const chosen = choices[idx];
      clearResponse();
      setState({ hudMode: 'thinking', screen: 'hud', statusMessage: 'Thinking...' });
      rebuildHUD();
      const state = getState();
      sendPrompt(chosen, state.currentAgent);
    }
  }
}

function handleEvent(event: EvenHubEvent): void {
  processAudioEvent(event);

  const listEvt = event.listEvent;
  if (listEvt) {
    const evtType = normalizeEventType(listEvt.eventType);
    log(`LIST evt=${evtType} idx=${listEvt.currentSelectItemIndex} name=${listEvt.currentSelectItemName}`);
    if (evtType === OsEventTypeList.CLICK_EVENT) {
      handleListSelect(listEvt.currentSelectItemIndex, listEvt.currentSelectItemName);
      return;
    }
  }

  const textEvt = event.textEvent;
  const sysEvt = event.sysEvent;

  if (textEvt || sysEvt) {
    const evtType = normalizeEventType(textEvt?.eventType ?? sysEvt?.eventType);

    switch (evtType) {
      case OsEventTypeList.CLICK_EVENT:
        if (getState().screen === 'choices' || getState().screen === 'presets') {
          const idx = (textEvt as any)?.currentSelectItemIndex ?? (sysEvt as any)?.currentSelectItemIndex;
          const name = (textEvt as any)?.currentSelectItemName ?? (sysEvt as any)?.currentSelectItemName;
          log(`SYS list-click fallback idx=${idx} name=${name}`);
          if (idx !== undefined || name !== undefined) {
            handleListSelect(idx, name);
            break;
          }
        }
        handleTap();
        break;
      case OsEventTypeList.DOUBLE_CLICK_EVENT:
        handleDoubleTap();
        break;
      case OsEventTypeList.SCROLL_TOP_EVENT:
        scrollThrottle(() => handleScroll('up'));
        break;
      case OsEventTypeList.SCROLL_BOTTOM_EVENT:
        scrollThrottle(() => handleScroll('down'));
        break;
      case OsEventTypeList.FOREGROUND_EXIT_EVENT:
        if (getState().isRecording) stopRecording();
        break;
    }
  }
}

// ── Initialization ────────────────────────────────────────────

async function main(): Promise<void> {
  setupPhoneUI();
  log('Starting Clawbber...');

  try {
    bridge = await waitForEvenAppBridge();
    log('Bridge ready');

    initState(getCurrentAgent());
    initAudio(bridge);
    initDisplay(bridge);

    await loadSavedConfig();
    log('Config loaded');

    await createHUD();
    log('HUD created');

    let prevScreen = 'hud';
    subscribe(() => {
      const state = getState();

      if (state.screen === 'choices' && prevScreen !== 'choices' && state.pendingChoices.length > 0) {
        showChoicesList(state.pendingChoices);
      }
      prevScreen = state.screen;

      render();
      updatePhoneUI();
    });

    bridge.onEvenHubEvent(handleEvent);

  } catch (e) {
    log(`Init error: ${e}`);
  }
}

main().catch(e => log(`Fatal: ${e}`));
