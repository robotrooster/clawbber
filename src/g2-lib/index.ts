/**
 * G2 display constants and helpers for Even Realities G2 glasses.
 *
 * Display: 576x288, 4-bit greyscale (16 shades of green)
 * Max 4 containers per page, exactly 1 must capture events.
 */

// Re-export both SDKs for convenience
export {
  waitForEvenAppBridge,
  EvenAppBridge,
  UserInfo,
  DeviceInfo,
  DeviceStatus,
  DeviceConnectType,
  DeviceModel,
  OsEventTypeList,
  StartUpPageCreateResult,
  EvenHubEventType,
  BridgeEvent,
  CreateStartUpPageContainer,
  RebuildPageContainer,
  ListContainerProperty,
  ListItemContainerProperty,
  TextContainerProperty,
  ImageContainerProperty,
  TextContainerUpgrade,
  ShutDownContaniner,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
} from '@evenrealities/even_hub_sdk';

export type {
  EvenHubEvent,
  AudioEventPayload,
} from '@evenrealities/even_hub_sdk';

export {
  EvenBetterSdk,
  EvenBetterPage,
  EvenBetterElementType,
} from '@jappyjan/even-better-sdk';

// ── Display constants ──────────────────────────────────────────────

export const G2 = {
  /** Canvas width in pixels */
  WIDTH: 576,
  /** Canvas height in pixels */
  HEIGHT: 288,

  /** Max containers per page */
  MAX_CONTAINERS: 4,

  /** Image container constraints */
  IMAGE_MIN_WIDTH: 20,
  IMAGE_MAX_WIDTH: 200,
  IMAGE_MIN_HEIGHT: 20,
  IMAGE_MAX_HEIGHT: 100,

  /** Text limits */
  TEXT_MAX_STARTUP: 1000,
  TEXT_MAX_UPGRADE: 2000,

  /** List limits */
  LIST_MAX_ITEMS: 20,
  LIST_ITEM_NAME_MAX: 64,

  /** Container name max length */
  CONTAINER_NAME_MAX: 16,

  /** Greyscale levels (0 = black, 15 = brightest green) */
  COLOR_BLACK: 0,
  COLOR_DIM: 5,
  COLOR_MID: 8,
  COLOR_BRIGHT: 13,
  COLOR_MAX: 15,

  /** Audio PCM specs */
  AUDIO_SAMPLE_RATE: 16000,
  AUDIO_FRAME_BYTES: 40,
  AUDIO_FRAME_DURATION_US: 10000,
} as const;

// ── Helpers ────────────────────────────────────────────────────────

/** Full-screen text container (event-capturing) */
export function fullScreenText(id: number, name: string, content: string): {
  containerID: number;
  containerName: string;
  xPosition: number;
  yPosition: number;
  width: number;
  height: number;
  content: string;
  isEventCapture: number;
  paddingLength: number;
} {
  return {
    containerID: id,
    containerName: name,
    xPosition: 0,
    yPosition: 0,
    width: G2.WIDTH,
    height: G2.HEIGHT,
    content,
    isEventCapture: 1,
    paddingLength: 4,
  };
}

/**
 * Normalize click events. The SDK maps eventType 0 (CLICK) to undefined.
 * This helper returns the correct OsEventTypeList value.
 */
export function normalizeEventType(eventType: number | undefined): number {
  return eventType ?? 0; // 0 = OsEventTypeList.CLICK_EVENT
}

/** Debounce scroll events (recommended 300ms cooldown) */
export function createScrollThrottle(cooldownMs = 300): (callback: () => void) => void {
  let lastFire = 0;
  return (callback) => {
    const now = Date.now();
    if (now - lastFire >= cooldownMs) {
      lastFire = now;
      callback();
    }
  };
}

/** Paginate text into chunks that fit the display (~400 chars per page) */
export function paginateText(text: string, charsPerPage = 400): string[] {
  const pages: string[] = [];
  for (let i = 0; i < text.length; i += charsPerPage) {
    pages.push(text.slice(i, i + charsPerPage));
  }
  return pages;
}
