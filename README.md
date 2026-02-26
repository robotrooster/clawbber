# Clawbber

AI-powered heads-up display for [Even Realities G2](https://www.evenrealities.com/) smart glasses.

Talk to AI through your glasses. Tap to record, get streamed responses paginated across a 3-zone HUD, scroll through pages, pick from quick presets, and answer AI-driven multiple choice questions — all hands-free.

## Features

- **Voice input** — Tap to record, tap to send. Transcribed via OpenAI Whisper.
- **Streamed AI responses** — Text streams in real-time, auto-paginated for the 576x288 display.
- **Quick presets** — Scroll down for pre-built prompts (weather, headlines, translate, etc.)
- **Multiple choice** — AI can present options as a scrollable list you tap to select.
- **Two AI providers:**
  - **OpenAI** — Direct API calls, no server needed. Uses GPT-4o.
  - **OpenClaw** — Self-hosted AI via proxy server.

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

## Setup (OpenClaw)

OpenClaw requires a proxy server to avoid CORS issues in the G2 WebView.

```bash
# 1. Build the frontend
npm run build

# 2. Set up the proxy server
cd server
npm install
cp .env.example .env
```

Edit `server/.env`:

```
OPENCLAW_URL=https://your-openclaw-instance.example.com
OPENCLAW_TOKEN=your-token
PORT=3848
```

```bash
# 3. Start the server (serves frontend + proxies to OpenClaw)
npm run dev
```

The server serves the built frontend and proxies `/v1/*` requests to your OpenClaw instance. Point the Even App to `http://your-machine:3848`.

On the phone settings page, select **OpenClaw**, enter the proxy server URL and token, and tap **Save**. Optionally add an OpenAI key for voice input (Whisper).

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
│   ├── openclaw.ts         OpenClaw provider
│   ├── audio.ts            Mic capture, PCM buffering
│   ├── whisper.ts          Client-side Whisper transcription
│   ├── agents.ts           Agent definitions
│   ├── presets.ts          Quick preset prompts
│   ├── g2-lib/             G2 SDK wrapper (constants + helpers)
│   └── settings/           React settings UI
└── server/                 OpenClaw proxy (optional)
    ├── .env.example
    └── src/
        ├── index.ts        Server entry
        └── server.ts       Static files + reverse proxy
```

## How It Works

```
G2 Glasses ←—BLE—→ iPhone (Even App WebView) ←—HTTPS—→ AI APIs
```

1. The Even App opens Clawbber in a WebView and injects `EvenAppBridge`
2. Tap → mic opens → PCM audio frames buffer in memory
3. Tap again → audio sent to OpenAI Whisper for transcription
4. Transcribed text → AI provider (OpenAI or OpenClaw) with streaming
5. SSE chunks accumulate → re-paginate → auto-follow latest page
6. `textContainerUpgrade` pushes updates to glasses display (flicker-free)
7. If AI includes `[CHOICES]...[/CHOICES]`, a list container appears for selection

## Configuration

All settings are persisted on the phone via the SDK's `bridge.setLocalStorage` (survives WebView reloads).

| Setting | Where | Notes |
|---|---|---|
| AI Provider | Phone UI dropdown | OpenAI or OpenClaw |
| OpenAI API Key | Phone UI | Used for chat (GPT-4o) and voice (Whisper) |
| OpenClaw URL | Phone UI | Your proxy server URL |
| OpenClaw Token | Phone UI | Auth token for OpenClaw |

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
