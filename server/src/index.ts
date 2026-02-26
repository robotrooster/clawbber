/**
 * Clawbber Proxy Server — zero config.
 *
 * Just run `npm start`. All API configuration (keys, URLs, tokens)
 * is entered on the phone settings page — nothing to configure here.
 *
 * Optional: PORT env var (default: 3848)
 */

import 'dotenv/config';
import { startServer, stopServer } from './server.js';

const PORT = parseInt(process.env.PORT || '3848', 10);
const STATIC_DIR = process.env.STATIC_DIR;

function main(): void {
  startServer(PORT, STATIC_DIR);

  const shutdown = () => {
    console.log('\nShutting down...');
    stopServer();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
