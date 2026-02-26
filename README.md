# Clawbber

AI-powered heads-up display for [Even Realities G2](https://www.evenrealities.com/) smart glasses.

Talk to AI through your glasses. Tap to record, get streamed responses paginated across a 3-zone HUD, scroll through pages, pick from quick presets, and answer AI-driven multiple choice questions — all hands-free.

## Features

- **Voice input** — Tap to record, tap to send. Transcribed via OpenAI Whisper.
- **Streamed AI responses** — Text streams in real-time, auto-paginated for the 576x288 display.
- **Quick presets** — Scroll down for pre-built prompts (weather, headlines, translate, etc.)
- **Multiple choice** — AI can present options as a scrollable list you tap to select.
- **Three AI providers:**
  - **OpenAI** — Direct API calls, no server needed. Uses GPT-4o.
  - **Anthropic** — Claude Sonnet via lightweight proxy server.
  - **OpenClaw** — Self-hosted AI via proxy server.
- **Configurable presets** — Add, remove, and customize quick prompts from the phone UI.

## Quick Start (OpenAI)

No server required. Just an OpenAI API key.

```bash
git clone https://github.com/your-user/clawbber.git
cd clawbber
npm install
npm run build
```

Then host the `dist/` folder on any web server and open the URL from the Even App. On the phone settings page, select **OpenAI**, enter your API key, and tap **Save**.

### Development

```bash
npm run dev     # Vite dev server with hot reload
```

Open the URL shown in the Even App, or use the simulator:

```bash
npm run sim     # Build + open in evenhub-simulator
```

## Setup (Anthropic / OpenClaw)

Anthropic and OpenClaw need a lightweight proxy server because their APIs don't support CORS (required by the G2 WebView). The proxy is zero-config — no `.env` file needed. All API keys and URLs are entered on the phone settings page.

```bash
# 1. Build the frontend
npm run build

# 2. Start the proxy server
cd server
npm install
npm start
```

That's it. The server serves the built frontend on port 3848 and forwards API requests to whatever URL the client specifies. Point the Even App to `http://your-machine:3848`.

On the phone settings page:
- **Anthropic** — Enter your Anthropic API key. Uses Claude Sonnet.
- **OpenClaw** — Enter your OpenClaw server URL and token/passcode.

## Gestures

| Gesture | Idle | Recording | Viewing response |
|---|---|---|---|
| **Tap** | Start voice recording | Stop & send to AI | Start new recording |
| **Double-tap** | Exit app | Cancel recording | Exit app |
| **Scroll down** | Open preset list | — | Next page |
| **Scroll up** | — | — | Previous page |

## HUD Layout

```
+--------------------------------------------------+ y=0
| C L A W B B E R | Ready                          | Status bar (32px)
+--------------------------------------------------+ y=32
|                                                  |
|  AI response text, paginated ~350 chars/page     | Content (224px)
|                                                  |
+--------------------------------------------------+ y=256
| Tap: voice  Scroll: presets  2x: exit            | Hint bar (32px)
+--------------------------------------------------+ y=288
```

Three text containers updated independently via `textContainerUpgrade` for flicker-free rendering on hardware.

## Project Structure

```
clawbber/
├── index.html              Phone UI (provider config, status, log)
├── settings.html           Settings page (React, even-realities-ui)
├── app.json                G2 app manifest
├── vite.config.ts          Build config with dev proxy
├── src/
│   ├── main.ts             Bridge init, event loop, phone UI
│   ├── state.ts            Centralized state store with pub/sub
│   ├── display.ts          3-zone HUD renderer
│   ├── pagination.ts       Streaming text pagination + choices detection
│   ├── provider.ts         AI provider abstraction, SSE parser
│   ├── openai-provider.ts  Direct OpenAI (GPT-4o)
│   ├── anthropic-provider.ts  Anthropic Claude (via proxy)
│   ├── openclaw.ts         OpenClaw provider (via proxy)
│   ├── audio.ts            Mic capture, PCM buffering
│   ├── whisper.ts          Client-side Whisper transcription
│   ├── agents.ts           Agent definitions
│   ├── presets.ts          Quick preset prompts
│   ├── g2-lib/             G2 SDK wrapper (constants + helpers)
│   └── settings/           React settings UI
└── server/                 Zero-config proxy (for Anthropic/OpenClaw)
    └── src/
        ├── index.ts        Server entry
        └── server.ts       Static files + generic reverse proxy
```

## How It Works

```
G2 Glasses ←—BLE—→ iPhone (Even App WebView) ←—HTTPS—→ AI APIs
```

1. The Even App opens Clawbber in a WebView and injects `EvenAppBridge`
2. Tap → mic opens → PCM audio frames buffer in memory
3. Tap again → audio sent to OpenAI Whisper for transcription
4. Transcribed text → AI provider (OpenAI, Anthropic, or OpenClaw) with streaming
5. SSE chunks accumulate → re-paginate → auto-follow latest page
6. `textContainerUpgrade` pushes updates to glasses display (flicker-free)
7. If AI includes `[CHOICES]...[/CHOICES]`, a list container appears for selection

## Configuration

All settings are persisted on the phone via the SDK's `bridge.setLocalStorage` (survives WebView reloads).

| Setting | Where | Notes |
|---|---|---|
| AI Provider | Phone UI dropdown | OpenAI, Anthropic, or OpenClaw |
| OpenAI API Key | Phone UI | Used for chat (GPT-4o) and voice (Whisper) |
| Anthropic API Key | Phone UI | Used for Claude Sonnet chat |
| OpenClaw URL | Phone UI | Your OpenClaw server URL |
| OpenClaw Token | Phone UI | Auth token for OpenClaw |
| Voice Key | Phone UI | Optional separate OpenAI key for Whisper (non-OpenAI providers) |

## Commands

```bash
npm run dev        # Vite dev server
npm run build      # Build to dist/
npm run preview    # Preview production build
npm run typecheck  # TypeScript type checking
npm run sim        # Build + open simulator
npm run pack       # Build + package as .ehpk
```

## G2 Hardware

- **Display:** 576 x 288 pixels, 4-bit greyscale (16 shades of green)
- **Input:** Touch gestures on temple tips, R1 ring for scroll/click
- **Audio:** 16kHz PCM mono microphone
- **Connectivity:** BLE 5.x to iPhone
- **No camera, no speaker**

## Credits

Built for the [Even Realities G2](https://www.evenrealities.com/) smart glasses community.

Uses the [Even Hub SDK](https://www.npmjs.com/package/@evenrealities/even_hub_sdk) and [Even Better SDK](https://www.npmjs.com/package/@jappyjan/even-better-sdk).

Inspired by [glint-public](https://github.com/redhelix/glint-public).

## License

MIT
