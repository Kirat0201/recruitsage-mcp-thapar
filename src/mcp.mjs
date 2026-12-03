#!/usr/bin/env node
import './stdout-guard.mjs';
import { createServer as createHttpServer } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { loadLocalAuth } from './auth.mjs';
import { openStore } from './store.mjs';
import { createServer } from './server.mjs';

// Credentials are optional at startup: cached tools still work, and live tools report
// a clear auth error. Never let a bad .env kill the process before the handshake.
try { loadLocalAuth(); }
catch (error) { console.error(`[recruitsage-mcp] credentials not loaded (${error.code ?? 'ERROR'}): ${error.message}`); }

const db = openStore();
const useHttp = process.argv.includes('--http') || process.env.MCP_TRANSPORT === 'http';

if (!useHttp) {
  await createServer(db).connect(new StdioServerTransport());
} else {
  const token = process.env.MCP_AUTH_TOKEN ?? '';
  if (token.length < 32) {
    console.error('[recruitsage-mcp] HTTP mode needs MCP_AUTH_TOKEN (at least 32 characters). Generate one with: openssl rand -hex 32');
    process.exit(1);
  }
  const expected = Buffer.from(`Bearer ${token}`);
  const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);
  const reply = (res, status, message) => res.writeHead(status, { 'content-type': 'application/json' })
    .end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }));

  const http = createHttpServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/mcp') return reply(res, 404, 'Not found; use /mcp');
    // Block DNS-rebinding: a browser page on another domain cannot spoof the Host header.
    const hostname = (req.headers.host ?? '').replace(/:\d+$/, '');
    if (!LOCAL_HOSTS.has(hostname)) return reply(res, 403, 'Host not allowed');
    const auth = Buffer.from(req.headers.authorization ?? '');
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) return reply(res, 401, 'Missing or invalid bearer token');
    if (req.method !== 'POST') return reply(res, 405, 'Stateless server: use POST');

    let body;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 1_000_000) return reply(res, 413, 'Body too large'); chunks.push(chunk); }
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch { return reply(res, 400, 'Invalid JSON body'); }

    // Stateless mode: a fresh server + transport per request, sharing one SQLite handle.
    const server = createServer(db);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (error) {
      console.error('[recruitsage-mcp] request failed:', error.message);
      if (!res.headersSent) reply(res, 500, 'Internal server error');
    }
  });

  const port = Number(process.env.MCP_PORT ?? 8765);
  http.listen(port, '127.0.0.1', () => {
    console.error(`[recruitsage-mcp] listening on http://127.0.0.1:${http.address().port}/mcp`);
  });
}
