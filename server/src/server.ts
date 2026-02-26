/**
 * Clawbber proxy server — zero-config CORS proxy + static file server.
 *
 * Routes:
 *   /proxy/*  → forwards to URL specified in X-Target-URL header
 *              (strips /proxy prefix, passes through all other headers)
 *   /*        → static files from dist/
 *
 * No .env needed. All API config comes from the client (phone settings).
 */

import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'http';
import { request as httpsRequest } from 'https';
import { readFile } from 'fs/promises';
import { join, extname } from 'path';
import { existsSync } from 'fs';
import { URL } from 'url';

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

let httpServer: ReturnType<typeof createServer> | null = null;

export function startServer(port: number, staticDir?: string): void {
  const distDir = staticDir || findDistDir();

  httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const urlPath = req.url?.split('?')[0] || '/';

    // CORS proxy: /proxy/* → target URL from header
    if (urlPath.startsWith('/proxy/')) {
      handleProxy(req, res);
      return;
    }

    // Serve static files
    if (!distDir) {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html><body><h1>Clawbber</h1><p>No frontend build found. Run: npm run build</p></body></html>');
      return;
    }

    let filePath = join(distDir, urlPath === '/' ? '/index.html' : urlPath);

    try {
      const data = await readFile(filePath);
      const ext = extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(data);
    } catch {
      // SPA fallback
      try {
        const indexData = await readFile(join(distDir, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(indexData);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    }
  });

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Clawbber proxy listening on http://0.0.0.0:${port}`);
    if (distDir) console.log(`Serving frontend from: ${distDir}`);
    console.log('All API config comes from client — no .env needed.');
  });
}

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Expose-Headers': '*',
};

function handleProxy(req: IncomingMessage, res: ServerResponse): void {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  const targetUrl = req.headers['x-target-url'] as string | undefined;
  if (!targetUrl) {
    res.writeHead(400, { 'Content-Type': 'text/plain', ...CORS_HEADERS });
    res.end('Missing X-Target-URL header');
    return;
  }

  let target: URL;
  try {
    target = new URL(targetUrl);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain', ...CORS_HEADERS });
    res.end('Invalid X-Target-URL');
    return;
  }

  // Build the path: strip /proxy, keep the rest
  const targetPath = req.url!.replace(/^\/proxy/, '') || '/';

  const isHttps = target.protocol === 'https:';
  const requester = isHttps ? httpsRequest : httpRequest;

  // Forward headers, skip proxy-specific and hop-by-hop
  const headers: Record<string, string | string[] | undefined> = {};
  for (const [key, val] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (['host', 'connection', 'x-target-url'].includes(lower)) continue;
    headers[key] = val;
  }
  headers['host'] = target.host;

  const proxyReq = requester(
    {
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: targetPath,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      // Merge CORS headers into the upstream response
      const responseHeaders = { ...proxyRes.headers, ...CORS_HEADERS };
      res.writeHead(proxyRes.statusCode || 502, responseHeaders);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (e) => {
    console.error('Proxy error:', e.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain', ...CORS_HEADERS });
    }
    res.end(`Proxy error: ${e.message}`);
  });

  req.pipe(proxyReq);
}

function findDistDir(): string | null {
  const candidates = [
    join(process.cwd(), '../dist'),
    join(process.cwd(), 'dist'),
  ];

  try {
    const fromFile = new URL('../dist', import.meta.url);
    candidates.push(fromFile.pathname);
  } catch {}

  for (const dir of candidates) {
    if (existsSync(join(dir, 'index.html'))) {
      return dir;
    }
  }

  console.warn('Frontend build not found. Run: npm run build (from project root)');
  return null;
}

export function stopServer(): void {
  if (httpServer) { httpServer.close(); httpServer = null; }
}
