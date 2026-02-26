/**
 * Clawbber - AI-Powered HUD for G2 Smart Glasses
 *
 * Voice input -> Whisper transcription -> AI -> streamed responses
 * paginated on a 3-zone HUD.
 *
 * Supports multiple AI providers:
 * - OpenAI Direct (no server needed, uses gpt-4o)
 * - Anthropic / Claude (needs proxy server, uses claude-sonnet-4-6)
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
import { getPresets, setPresets, DEFAULT_PRESETS, type Preset } from './presets';
import { sendPrompt, clearHistory, setProvider, isProviderReady, type ProviderType } from './provider';
import { createOpenAIProvider } from './openai-provider';
import { createAnthropicProvider } from './anthropic-provider';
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
    const providerNames: Record<ProviderType, string> = {
      openai: 'OpenAI',
      anthropic: 'Anthropic',
      openclaw: 'OpenClaw',
    };
    let agentLine = `Provider: ${providerNames[state.providerType] || state.providerType}`;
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
  const openaiFields = document.getElementById('openai-fields');
  const anthropicFields = document.getElementById('anthropic-fields');
  const openclawFields = document.getElementById('openclaw-fields');
  const voiceFields = document.getElementById('voice-fields');

  if (!providerSelect) return;

  const provider = providerSelect.value;
  // OpenAI: show OpenAI key (used for both chat + voice), hide everything else
  if (openaiFields) openaiFields.style.display = provider === 'openai' ? 'block' : 'none';
  // Anthropic: show Anthropic key + optional voice key
  if (anthropicFields) anthropicFields.style.display = provider === 'anthropic' ? 'block' : 'none';
  // OpenClaw: show info
  if (openclawFields) openclawFields.style.display = provider === 'openclaw' ? 'block' : 'none';
  // Voice key: show for non-OpenAI providers (they need a separate OpenAI key for Whisper)
  if (voiceFields) voiceFields.style.display = provider !== 'openai' ? 'block' : 'none';
}

interface Config {
  providerType: ProviderType;
  openaiKey: string;
  anthropicKey: string;
  openclawUrl: string;
  openclawToken: string;
  voiceKey: string;
}

function applyConfig(cfg: Config): void {
  clearHistory();

  switch (cfg.providerType) {
    case 'openai':
      if (cfg.openaiKey) {
        setProvider(createOpenAIProvider(cfg.openaiKey));
        setWhisperKey(cfg.openaiKey); // same key for voice
        setState({ connection: 'ready', providerType: 'openai', lastError: null });
        log('Provider: OpenAI Direct');
      } else {
        setState({ connection: 'unconfigured', providerType: 'openai' });
      }
      return;

    case 'anthropic':
      if (cfg.anthropicKey) {
        setProvider(createAnthropicProvider(cfg.anthropicKey));
        setState({ connection: 'ready', providerType: 'anthropic', lastError: null });
        log('Provider: Anthropic (Claude)');
      } else {
        setState({ connection: 'unconfigured', providerType: 'anthropic' });
      }
      break;

    case 'openclaw':
      if (cfg.openclawUrl) {
        setProvider(createOpenClawProvider(cfg.openclawUrl, cfg.openclawToken));
        setState({ connection: 'ready', providerType: 'openclaw', lastError: null });
        log('Provider: OpenClaw');
      } else {
        setState({ connection: 'unconfigured', providerType: 'openclaw' });
      }
      break;
  }

  // For non-OpenAI providers, voice needs a separate OpenAI key
  const whisperKey = cfg.voiceKey || cfg.openaiKey;
  if (whisperKey) {
    setWhisperKey(whisperKey);
  }
  if (!isWhisperReady()) {
    log('No OpenAI key — voice disabled, presets still work');
  }
}

function setupPhoneUI(): void {
  const providerToggle = document.getElementById('provider-toggle');
  const providerBody = document.getElementById('provider-body');
  if (providerToggle && providerBody) {
    providerToggle.addEventListener('click', () => {
      providerToggle.classList.toggle('open');
      providerBody.classList.toggle('open');
    });
  }

  const providerSelect = document.getElementById('provider-select') as HTMLSelectElement;
  const btnSave = document.getElementById('btn-save') as HTMLButtonElement;

  if (!providerSelect || !btnSave) return;

  providerSelect.addEventListener('change', updateFieldVisibility);
  updateFieldVisibility();

  btnSave.addEventListener('click', async () => {
    const providerType = providerSelect.value as ProviderType;
    const openaiKey = (document.getElementById('openai-key') as HTMLInputElement)?.value.trim() || '';
    const anthropicKey = (document.getElementById('anthropic-key') as HTMLInputElement)?.value.trim() || '';
    const openclawUrl = (document.getElementById('openclaw-url') as HTMLInputElement)?.value.trim() || '';
    const openclawToken = (document.getElementById('openclaw-token') as HTMLInputElement)?.value.trim() || '';
    const voiceKey = (document.getElementById('voice-key') as HTMLInputElement)?.value.trim() || '';

    await setStorage('clawbber_provider', providerType);
    if (openaiKey) await setStorage('clawbber_openai_key', openaiKey);
    if (anthropicKey) await setStorage('clawbber_anthropic_key', anthropicKey);
    if (openclawUrl) await setStorage('clawbber_openclaw_url', openclawUrl);
    if (openclawToken) await setStorage('clawbber_openclaw_token', openclawToken);
    if (voiceKey) await setStorage('clawbber_voice_key', voiceKey);

    applyConfig({ providerType, openaiKey, anthropicKey, openclawUrl, openclawToken, voiceKey });
    log('Config saved');
  });
}

async function loadSavedConfig(): Promise<void> {
  const [providerType, openaiKey, anthropicKey, openclawUrl, openclawToken, voiceKey] = await Promise.all([
    getStorage('clawbber_provider'),
    getStorage('clawbber_openai_key'),
    getStorage('clawbber_anthropic_key'),
    getStorage('clawbber_openclaw_url'),
    getStorage('clawbber_openclaw_token'),
    getStorage('clawbber_voice_key'),
  ]);

  const validTypes: ProviderType[] = ['openai', 'anthropic', 'openclaw'];
  const pt = validTypes.includes(providerType as ProviderType)
    ? (providerType as ProviderType)
    : 'openai';

  // Populate phone UI
  const providerSelect = document.getElementById('provider-select') as HTMLSelectElement;
  if (providerSelect) providerSelect.value = pt;

  const fields: [string | null, string][] = [
    [openaiKey, 'openai-key'],
    [anthropicKey, 'anthropic-key'],
    [openclawUrl, 'openclaw-url'],
    [openclawToken, 'openclaw-token'],
    [voiceKey, 'voice-key'],
  ];
  for (const [val, id] of fields) {
    if (val) {
      const el = document.getElementById(id) as HTMLInputElement;
      if (el) el.value = val;
    }
  }
  updateFieldVisibility();

  applyConfig({
    providerType: pt,
    openaiKey: openaiKey || '',
    anthropicKey: anthropicKey || '',
    openclawUrl: openclawUrl || '',
    openclawToken: openclawToken || '',
    voiceKey: voiceKey || '',
  });
}

// ── Presets UI ───────────────────────────────────────────────

function renderPresetsUI(): void {
  const container = document.getElementById('presets-list');
  if (!container) return;

  container.innerHTML = '';
  const currentPresets = getPresets();

  currentPresets.forEach((preset, i) => {
    const row = document.createElement('div');
    row.className = 'preset-row';
    row.innerHTML = `
      <div class="preset-info">
        <span class="preset-name">${escapeHtml(preset.name)}</span>
        <span class="preset-prompt">${escapeHtml(preset.prompt)}</span>
      </div>
      <button class="preset-del" data-idx="${i}">&times;</button>
    `;
    container.appendChild(row);
  });

  // Delete buttons
  container.querySelectorAll('.preset-del').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx = parseInt((btn as HTMLElement).dataset.idx || '0', 10);
      const updated = getPresets().filter((_, j) => j !== idx);
      setPresets(updated);
      await savePresets();
      renderPresetsUI();
    });
  });
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function savePresets(): Promise<void> {
  await setStorage('clawbber_presets', JSON.stringify(getPresets()));
  log(`Presets saved (${getPresets().length})`);
}

async function loadPresets(): Promise<void> {
  const stored = await getStorage('clawbber_presets');
  if (stored) {
    try {
      const parsed = JSON.parse(stored) as Preset[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        setPresets(parsed);
      }
    } catch {}
  }
  renderPresetsUI();
}

function setupPresetsUI(): void {
  const toggle = document.getElementById('presets-toggle');
  const body = document.getElementById('presets-body');
  if (toggle && body) {
    toggle.addEventListener('click', () => {
      toggle.classList.toggle('open');
      body.classList.toggle('open');
    });
  }

  const btnAdd = document.getElementById('btn-add-preset') as HTMLButtonElement;
  const btnReset = document.getElementById('btn-reset-presets') as HTMLButtonElement;

  if (btnAdd) {
    btnAdd.addEventListener('click', async () => {
      const nameEl = document.getElementById('new-preset-name') as HTMLInputElement;
      const promptEl = document.getElementById('new-preset-prompt') as HTMLInputElement;
      const name = nameEl?.value.trim();
      const prompt = promptEl?.value.trim();
      if (!name || !prompt) return;

      const updated = [...getPresets(), { name, prompt }];
      setPresets(updated);
      await savePresets();
      renderPresetsUI();
      if (nameEl) nameEl.value = '';
      if (promptEl) promptEl.value = '';
    });
  }

  if (btnReset) {
    btnReset.addEventListener('click', async () => {
      setPresets([...DEFAULT_PRESETS]);
      await savePresets();
      renderPresetsUI();
    });
  }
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
      showPresetList(getPresets());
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
    const currentPresets = getPresets();
    const idx = resolveIndex(currentPresets);
    log(`PRESET ${idx}: ${itemName ?? currentPresets[idx]?.name}`);
    if (idx >= 0 && idx < currentPresets.length) {
      const preset = currentPresets[idx];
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
  setupPresetsUI();
  log('Starting Clawbber...');

  try {
    bridge = await waitForEvenAppBridge();
    log('Bridge ready');

    initState(getCurrentAgent());
    initAudio(bridge);
    initDisplay(bridge);

    await loadSavedConfig();
    await loadPresets();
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
