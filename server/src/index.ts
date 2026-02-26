/**
 * Clawbber Server — static files + reverse proxy to OpenClaw.
 *
 * Serves the Clawbber frontend and proxies /v1/* to your OpenClaw instance,
 * so everything is same-origin (no CORS issues from the WebView).
 *
 * Environment variables:
 * - PORT: Server port (default: 3848)
 * - OPENCLAW_URL: OpenClaw base URL (e.g. http://localhost:18789)
 * - OPENCLAW_TOKEN: Bearer token for OpenClaw auth
 * - STATIC_DIR: Path to built frontend (auto-detected if omitted)
 */

import 'dotenv/config';
import { startServer, stopServer } from './server.js';

const PORT = parseInt(process.env.PORT || '3848', 10);
const OPENCLAW_URL = process.env.OPENCLAW_URL || '';
const OPENCLAW_TOKEN = process.env.OPENCLAW_TOKEN || '';
const STATIC_DIR = process.env.STATIC_DIR;

function main(): void {
  if (!OPENCLAW_URL) {
    console.error('OPENCLAW_URL not set. Add it to .env or environment.');
    process.exit(1);
  }

  startServer(PORT, OPENCLAW_URL, OPENCLAW_TOKEN, STATIC_DIR);

  const shutdown = () => {
    console.log('\nShutting down...');
    stopServer();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  console.log(`
+----------------------------------------------------------+
|                  Clawbber Proxy Server                    |
+----------------------------------------------------------+
  Port:        ${PORT}
  OpenClaw:    ${OPENCLAW_URL}
  Auth:        ${OPENCLAW_TOKEN ? 'Set' : 'None'}
+----------------------------------------------------------+
  `);
}

main();
