/**
 * 3-container HUD renderer for Clawbber.
 *
 * Layout:
 * +--------------------------------------------------+ y=0
 * | [GEN] Ready                                      | Status (ID=1, h=32)
 * +--------------------------------------------------+ y=32
 * |                                                  |
 * |  Content area (idle text / response / recording) | Content (ID=2, h=224, isEventCapture=1)
 * |                                                  |
 * +--------------------------------------------------+ y=256
 * | Tap: voice  Scroll: presets  2x: agent           | Hints (ID=3, h=32)
 * +--------------------------------------------------+ y=288
 */

import {
  CreateStartUpPageContainer,
  RebuildPageContainer,
  TextContainerProperty,
  TextContainerUpgrade,
  ListContainerProperty,
  ListItemContainerProperty,
  G2,
  type EvenAppBridge,
} from '@even/g2-lib';
import { getState, type HudMode, type ConnectionStatus } from './state';
import type { Preset } from './presets';

let bridge: EvenAppBridge;

// Track last content to avoid redundant updates
let lastStatus = '';
let lastContent = '';
let lastHints = '';

// Throttle content updates during streaming
let contentUpdatePending = false;
let lastContentUpdateTime = 0;
const CONTENT_THROTTLE_MS = 200;

// Thinking animation
let thinkingTimer: ReturnType<typeof setInterval> | null = null;
let thinkingFrame = 0;
const THINKING_DOTS = ['·', '· ·', '· · ·'];
let lastHudMode: HudMode | null = null;

export function initDisplay(appBridge: EvenAppBridge): void {
  bridge = appBridge;
}

export async function createHUD(): Promise<void> {
  const statusText = formatStatus();
  const contentText = getContentText();
  const hintsText = formatHints();

  lastStatus = statusText;
  lastContent = contentText;
  lastHints = hintsText;

  await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: 3,
      textObject: [
        new TextContainerProperty({
          containerID: 1,
          containerName: 'status',
          xPosition: 0,
          yPosition: 0,
          width: G2.WIDTH,
          height: 32,
          content: statusText,
          isEventCapture: 0,
          paddingLength: 4,
        }),
        new TextContainerProperty({
          containerID: 2,
          containerName: 'content',
          xPosition: 0,
          yPosition: 32,
          width: G2.WIDTH,
          height: 224,
          content: contentText,
          isEventCapture: 1,
          paddingLength: 8,
        }),
        new TextContainerProperty({
          containerID: 3,
          containerName: 'hints',
          xPosition: 0,
          yPosition: 256,
          width: G2.WIDTH,
          height: 32,
          content: hintsText,
          isEventCapture: 0,
          paddingLength: 4,
        }),
      ],
    })
  );
}

export async function rebuildHUD(): Promise<void> {
  const statusText = formatStatus();
  const contentText = getContentText();
  const hintsText = formatHints();

  lastStatus = statusText;
  lastContent = contentText;
  lastHints = hintsText;

  await bridge.rebuildPageContainer(
    new RebuildPageContainer({
      containerTotalNum: 3,
      textObject: [
        new TextContainerProperty({
          containerID: 1,
          containerName: 'status',
          xPosition: 0,
          yPosition: 0,
          width: G2.WIDTH,
          height: 32,
          content: statusText,
          isEventCapture: 0,
          paddingLength: 4,
        }),
        new TextContainerProperty({
          containerID: 2,
          containerName: 'content',
          xPosition: 0,
          yPosition: 32,
          width: G2.WIDTH,
          height: 224,
          content: contentText,
          isEventCapture: 1,
          paddingLength: 8,
        }),
        new TextContainerProperty({
          containerID: 3,
          containerName: 'hints',
          xPosition: 0,
          yPosition: 256,
          width: G2.WIDTH,
          height: 32,
          content: hintsText,
          isEventCapture: 0,
          paddingLength: 4,
        }),
      ],
    })
  );
}

async function doStatusUpdate(text: string): Promise<void> {
  if (text === lastStatus) return;
  lastStatus = text;

  try {
    await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: 1,
        containerName: 'status',
        content: text,
        contentOffset: 0,
        contentLength: G2.TEXT_MAX_UPGRADE,
      })
    );
  } catch (e) {
    console.error('Status update failed:', e);
  }
}

async function doContentUpdate(text: string): Promise<void> {
  if (text === lastContent) return;
  lastContent = text;
  lastContentUpdateTime = Date.now();

  try {
    await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: 2,
        containerName: 'content',
        content: text,
        contentOffset: 0,
        contentLength: G2.TEXT_MAX_UPGRADE,
      })
    );
  } catch (e) {
    console.error('Content update failed:', e);
  }
}

async function doHintsUpdate(text: string): Promise<void> {
  if (text === lastHints) return;
  lastHints = text;

  try {
    await bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: 3,
        containerName: 'hints',
        content: text,
        contentOffset: 0,
        contentLength: G2.TEXT_MAX_UPGRADE,
      })
    );
  } catch (e) {
    console.error('Hints update failed:', e);
  }
}

export async function showPresetList(presetList: Preset[]): Promise<void> {
  await bridge.rebuildPageContainer(
    new RebuildPageContainer({
      containerTotalNum: 2,
      textObject: [
        new TextContainerProperty({
          containerID: 1,
          containerName: 'ptitle',
          xPosition: 0,
          yPosition: 0,
          width: G2.WIDTH,
          height: 32,
          content: 'Quick Presets',
          isEventCapture: 0,
          paddingLength: 4,
        }),
      ],
      listObject: [
        new ListContainerProperty({
          containerID: 2,
          containerName: 'plist',
          xPosition: 0,
          yPosition: 32,
          width: G2.WIDTH,
          height: 256,
          isEventCapture: 1,
          itemContainer: new ListItemContainerProperty({
            itemCount: presetList.length,
            itemName: presetList.map(p => p.name),
          }),
        }),
      ],
    })
  );
}

export async function showChoicesList(choices: string[]): Promise<void> {
  await bridge.rebuildPageContainer(
    new RebuildPageContainer({
      containerTotalNum: 2,
      textObject: [
        new TextContainerProperty({
          containerID: 1,
          containerName: 'ctitle',
          xPosition: 0,
          yPosition: 0,
          width: G2.WIDTH,
          height: 32,
          content: 'Choose:',
          isEventCapture: 0,
          paddingLength: 4,
        }),
      ],
      listObject: [
        new ListContainerProperty({
          containerID: 2,
          containerName: 'clist',
          xPosition: 0,
          yPosition: 32,
          width: G2.WIDTH,
          height: 256,
          isEventCapture: 1,
          itemContainer: new ListItemContainerProperty({
            itemCount: choices.length,
            itemName: choices,
          }),
        }),
      ],
    })
  );
}

// ── Content helpers ─────────────────────────────────────────

function getContentText(): string {
  const state = getState();

  switch (state.hudMode) {
    case 'idle':
      return getIdleContent();

    case 'recording': {
      const secs = state.recordingDuration;
      const bar = '\u2501'.repeat(Math.min(secs + 1, 16));
      return `${bar} ${secs}s`;
    }

    case 'thinking':
      return THINKING_DOTS[thinkingFrame % THINKING_DOTS.length];

    case 'streaming':
    case 'done':
      return state.responsePages[state.currentPage] || '';
  }
}

function getIdleContent(): string {
  const state = getState();

  if (state.connection === 'ready') {
    return `Tap to start voice input\nScroll down for presets\nDouble-tap to exit`;
  }

  if (state.lastError) {
    return `${state.lastError}\n\nCheck phone settings.`;
  }

  return `Set OpenAI key on phone\nfor voice input.\n\nScroll down for presets.`;
}

// ── Formatting helpers ──────────────────────────────────────

function formatStatus(): string {
  const state = getState();
  const tag = 'C L A W B B E R';

  switch (state.hudMode) {
    case 'idle': {
      if (state.statusMessage) {
        return `${tag} | ${state.statusMessage}`;
      }
      const connText = connectionLabel(state.connection);
      return `${tag} | ${connText}`;
    }
    case 'recording':
      return `${tag} | Recording...`;
    case 'thinking':
      return `${tag} | ${state.statusMessage || 'Thinking...'}`;
    case 'streaming':
      return `${tag} | Streaming...`;
    case 'done': {
      const total = state.responsePages.length;
      if (total > 1) {
        return `${tag} | Page ${state.currentPage + 1}/${total}`;
      }
      return `${tag} | Done`;
    }
  }
}

function connectionLabel(conn: ConnectionStatus): string {
  switch (conn) {
    case 'ready': return 'Ready';
    case 'error': return 'Error';
    case 'unconfigured': return 'Not configured';
  }
}

function formatHints(): string {
  const state = getState();

  if (state.screen === 'presets') {
    return 'Tap: select  2x: back';
  }

  switch (state.hudMode) {
    case 'idle':
      if (state.connection === 'ready') {
        return 'Tap: voice  Scroll: presets  2x: exit';
      }
      return '2x: exit';
    case 'recording':
      return 'Tap: send  2x: cancel';
    case 'thinking':
      return 'Waiting for response...';
    case 'streaming':
    case 'done': {
      const total = state.responsePages.length;
      if (total > 1) {
        return `Scroll: pages  Tap: voice  2x: exit`;
      }
      return 'Tap: voice  2x: exit';
    }
  }
}

/**
 * Full render cycle: update all 3 HUD zones based on current state.
 */
export function render(): void {
  const state = getState();

  if (state.screen === 'presets' || state.screen === 'choices') return;

  // Manage thinking animation timer
  if (state.hudMode === 'thinking' && !thinkingTimer) {
    thinkingFrame = 0;
    thinkingTimer = setInterval(() => {
      thinkingFrame = (thinkingFrame + 1) % THINKING_DOTS.length;
      doContentUpdate(THINKING_DOTS[thinkingFrame]);
    }, 400);
  } else if (state.hudMode !== 'thinking' && thinkingTimer) {
    clearInterval(thinkingTimer);
    thinkingTimer = null;
  }

  const statusText = formatStatus();
  const contentText = getContentText();
  const hintsText = formatHints();

  // Throttle content updates during streaming
  if (state.isStreaming) {
    const now = Date.now();
    if (now - lastContentUpdateTime < CONTENT_THROTTLE_MS) {
      if (!contentUpdatePending) {
        contentUpdatePending = true;
        setTimeout(() => {
          contentUpdatePending = false;
          render();
        }, CONTENT_THROTTLE_MS);
      }
      // Still update status and hints immediately
      doStatusUpdate(statusText);
      doHintsUpdate(hintsText);
      return;
    }
  }
  contentUpdatePending = false;

  doStatusUpdate(statusText);
  doContentUpdate(contentText);
  doHintsUpdate(hintsText);
}
