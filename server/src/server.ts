/**
 * HTTP server: serves static files + proxies API requests.
 *
 * Routes:
 *   /v1/*         → OpenClaw (auth from env)
 *   /anthropic/*  → api.anthropic.com (API key from client header)
 *   /*            → static files from dist/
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

const ANTHROPIC_TARGET = new URL('https://api.anthropic.com');

let httpServer: ReturnType<typeof createServer> | null = null;

export function startServer(port: number, openclawUrl: string, openclawToken: string, staticDir?: string): void {
  const distDir = staticDir || findDistDir();
  const parsedTarget = openclawUrl ? new URL(openclawUrl) : null;

  httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const urlPath = req.url?.split('?')[0] || '/';

    // Proxy /v1/* to OpenClaw
    if (urlPath.startsWith('/v1/') && parsedTarget) {
      proxyRequest(req, res, parsedTarget, req.url || '/', { authorization: `Bearer ${openclawToken}` });
      return;
    }

    // Proxy /anthropic/* to api.anthropic.com (strip /anthropic prefix)
    if (urlPath.startsWith('/anthropic/')) {
      const targetPath = req.url!.replace(/^\/anthropic/, '');
      proxyRequest(req, res, ANTHROPIC_TARGET, targetPath, {});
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
    console.log(`Listening on port ${port}`);
    if (distDir) console.log(`Serving frontend from: ${distDir}`);
  });
}

/**
 * Generic reverse proxy. Forwards the request to `target`, optionally
 * overriding or injecting headers via `extraHeaders`.
 */
function proxyRequest(
  req: IncomingMessage,
  res: ServerResponse,
  target: URL,
  targetPath: string,
  extraHeaders: Record<string, string>,
): void {
  const isHttps = target.protocol === 'https:';
  const requester = isHttps ? httpsRequest : httpRequest;

  // Forward headers, replacing host
  const headers: Record<string, string | string[] | undefined> = {};
  for (const [key, val] of Object.entries(req.headers)) {
    if (['host', 'connection'].includes(key.toLowerCase())) continue;
    headers[key] = val;
  }
  headers['host'] = target.host;

  // Apply extra headers (override existing)
  for (const [key, val] of Object.entries(extraHeaders)) {
    if (val) headers[key] = val;
  }

  const proxyReq = requester(
    {
      hostname: target.hostname,
      port: target.port || (isHttps ? 443 : 80),
      path: targetPath,
      method: req.method,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    }
  );

  proxyReq.on('error', (e) => {
    console.error('Proxy error:', e.message);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'text/plain' });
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
