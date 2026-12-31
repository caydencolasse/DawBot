// DAWbot API server. Node 22.13+, no npm dependencies.
// The plugin's Helper uses /v1/messages and /v1/coach here; the phone app uses the routes in app.mjs.
//
// Why: the Helper app should never ship with your Anthropic/OpenAI keys inside it.
// In production the Helper points its Base URL at https://api.dawbot.ai and sends the
// user's DAWbot token; this proxy checks the token, forwards the request with YOUR
// key. Claude usage is logged; production billing/auth are outside this dev proxy.
//
// Run:  ANTHROPIC_API_KEY=... OPENAI_API_KEY=... DAWBOT_DEV_TOKENS=devtoken123 node server/proxy.mjs
// Then in DAWbot Helper's config.json set: "baseUrl": "http://localhost:8787", "authToken": "devtoken123"

import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { createApp } from './app.mjs';
import { askCoach } from './coach.mjs';

const PORT = Number(process.env.PORT || 8787);
// This computer only, unless HOST says otherwise. HOST=0.0.0.0 lets a phone on the same Wi-Fi reach it.
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 8 * 1024 * 1024; // screenshots are ~150-400 KB as JPEG
const TOKENS = new Set((process.env.DAWBOT_DEV_TOKENS || '').split(',').map(s => s.trim()).filter(Boolean));

const ROUTES = {
  '/v1/messages': {
    url: 'https://api.anthropic.com/v1/messages',
    headers: () => ({ 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }),
  },
  '/v1/coach': {},
};

// token -> { input, output, requests }. Replace with your database + credit ledger.
const usage = new Map();

function send(res, status, obj) {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

export function createProxy({ tokens = TOKENS, coach = askCoach, app = null } = {}) {
return http.createServer(async (req, res) => {
  const route = Object.hasOwn(ROUTES, req.url) ? ROUTES[req.url] : null;
  if (app && !route) return app.handle(req, res);
  if (req.method !== 'POST' || !route) return send(res, 404, { error: { message: 'Not found' } });

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!tokens.has(token)) return send(res, 401, { error: { message: 'Invalid or expired DAWbot token' } });

  // TODO(production): look up the user's subscription/credit balance here and reject with 402 when empty.

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) return send(res, 413, { error: { message: 'Request too large' } });
    chunks.push(chunk);
  }

  try {
    if (req.url === '/v1/coach') {
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
      catch { return send(res, 400, { error: { message: 'Invalid JSON' } }); }
      return send(res, 200, await coach(body));
    }
    const upstream = await fetch(route.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...route.headers() },
      body: Buffer.concat(chunks),
    });
    const text = await upstream.text();

    try {
      const u = JSON.parse(text).usage;
      if (u) {
        const entry = usage.get(token) || { input: 0, output: 0, requests: 0 };
        entry.input += u.input_tokens ?? u.prompt_tokens ?? 0;
        entry.output += u.output_tokens ?? u.completion_tokens ?? 0;
        entry.requests += 1;
        usage.set(token, entry);
        console.log(`[usage] ${token.slice(0, 6)}… ${JSON.stringify(entry)}`);
      }
    } catch { /* non-JSON error body: pass through */ }

    res.writeHead(upstream.status, { 'content-type': 'application/json' });
    res.end(text);
  } catch (err) {
    send(res, err.status || 502, { error: { message: req.url === '/v1/coach' ? err.message : 'Upstream request failed' } });
  }
});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await createApp({ coach: askCoach });
  createProxy({ app }).listen(PORT, HOST, () => {
    console.log(`DAWbot server listening on http://${HOST}:${PORT}`);
    for (const [name, on] of Object.entries(app.features)) console.log(`  ${on ? 'on ' : 'off'}  ${name}`);
  });
}
