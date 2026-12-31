// Runs the real server, database and ffmpeg. Only the paid or remote services are stood in for, here in the tests.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from './app.mjs';
import { createProviders, youtubeId } from './providers.mjs';
import { createProxy } from './proxy.mjs';
import { openStore } from './store.mjs';

const tone = (seconds, ...codec) => spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, ...codec, '-'], { maxBuffer: 1e9 }).stdout;
const MP3 = tone(12, '-f', 'mp3');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ID = '11111111-2222-3333-4444-555555555555';
const TRACK = { id: ID, title: 'Rain', creator: 'Ann', url: 'https://cdn.example/rain.mp3', duration: 4000, license: 'by', license_version: '4.0', attribution: '"Rain" by Ann is licensed under CC BY 4.0.' };

async function start(t, { env = {}, answer = () => json({}, 500), coach } = {}) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dawbot-test-'));
  const calls = [];
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    return answer(String(url), calls.at(-1));
  };
  const all = { ELEVENLABS_API_KEY: 'el-secret', OPENAI_API_KEY: 'oa-secret', BREVO_API_KEY: 'br-secret', DAWBOT_MAIL_FROM: 'hi@example.com', YTDLP_PATH: '/none', ...env };
  const app = await createApp({ env: all, dataDir: dir, providers: createProviders({ env: all, fetchImpl, coach }) });
  const server = createProxy({ tokens: new Set(['dev']), app });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (token) => async (method, route, body) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + route, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
    const isJson = res.headers.get('content-type')?.includes('json');
    return { status: res.status, type: res.headers.get('content-type'), data: isJson ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
  const phone = async () => {
    const { token } = (await call()('POST', '/v1/account')).data;
    const api = call(token);
    api.token = token;
    api.job = async (kind, input) => {
      const made = await api('POST', '/v1/jobs', { kind, input });
      if (made.status !== 202) return { ...made.data, http: made.status };
      for (;;) {
        const j = (await api('GET', `/v1/jobs/${made.data.id}`)).data;
        if (j.status !== 'working') return { ...j, id: made.data.id };
        await new Promise((r) => setTimeout(r, 20));
      }
    };
    return api;
  };
  return { call, phone, calls, dir, base };
}

function seconds(b) {
  if (b.subarray(0, 4).toString() === 'RIFF') return b.readUInt32LE(b.indexOf('data') + 4) / b.readUInt32LE(28);
  return Number(spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', '-'], { input: b }).stdout);
}

test('music is trimmed to whole bars and the key never leaves the server', async (t) => {
  const { phone, calls } = await start(t, { answer: () => new Response(MP3) });
  const a = await phone();
  const j = await a.job('music', { prompt: 'warm house chords', bpm: 120, bars: 4, key: 'A minor' });
  assert.equal(j.status, 'done');
  const audio = await a('GET', `/v1/jobs/${j.id}/audio`);
  assert.equal(audio.type, 'audio/wav');
  assert.equal(audio.data.subarray(0, 4).toString(), 'RIFF');
  assert.ok(Math.abs(seconds(audio.data) - 8) < 0.002);
  assert.match(calls[0].url, /^https:\/\/api\.elevenlabs\.io\/v1\/music\?/);
  assert.equal(calls[0].body.music_length_ms, 8000);
  assert.equal(calls[0].body.force_instrumental, true);
  assert.equal(calls[0].headers['xi-api-key'], 'el-secret');
  assert.ok(!JSON.stringify(j).includes('secret'));
  // Someone else can't fetch it.
  assert.equal((await (await phone())('GET', `/v1/jobs/${j.id}/audio`)).status, 404);
});

test('sound effects, and provider failures give the use back without leaking details', async (t) => {
  let ok = true;
  const { phone } = await start(t, { env: { DAWBOT_LIMIT_SOUND: '1' }, answer: () => (ok ? new Response(MP3) : json({ detail: { status: 'x', message: 'account el-secret is empty' } }, 401)) });
  const a = await phone();
  ok = false;
  const bad = await a.job('sound', { prompt: 'riser', seconds: 2 });
  assert.equal(bad.status, 'failed');
  assert.ok(!bad.error.includes('secret'));
  ok = true;
  assert.equal((await a.job('sound', { prompt: 'riser', seconds: 2 })).status, 'done');
  assert.equal((await a.job('sound', { prompt: 'riser', seconds: 2 })).http, 429);
});

test('narration is generated once and then shared', async (t) => {
  const { phone, calls } = await start(t, { env: { DAWBOT_LIMIT_SPEECH: '1' }, answer: () => new Response(MP3) });
  assert.equal((await (await phone()).job('speech', { text: 'Hello' })).status, 'done');
  await new Promise((r) => setTimeout(r, 50));
  const b = await phone();
  assert.equal((await b.job('speech', { text: 'Hello' })).status, 'done');
  assert.equal((await b.job('speech', { text: 'Hello' })).status, 'done');
  assert.equal(calls.length, 1);
});

test('MIDI notes are checked and cut to the clip', async (t) => {
  const notes = [{ pitch: 60, start: 0, length: 99, velocity: 200 }, { pitch: 300, start: 0, length: 1, velocity: 90 }, { pitch: 62, start: 8, length: 1, velocity: 90 }];
  const { phone, calls } = await start(t, { answer: () => json({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ title: 'Riff', notes }) }] }] }) });
  const j = await (await phone()).job('midi', { prompt: 'sad riff', part: 'melody', key: 'C minor', bpm: 90, bars: 2 });
  assert.deepEqual(j.info, { title: 'Riff', notes: [{ pitch: 60, start: 0, length: 8, velocity: 127 }], bpm: 90, beats: 8, drums: false });
  assert.equal(calls[0].body.text.format.strict, true);
});

test('the coach answers as a job', async (t) => {
  const { phone } = await start(t, { coach: async (b) => ({ answer: `About ${b.question}`, steps: [] }) });
  assert.equal((await (await phone()).job('coach', { question: 'kicks' })).info.answer, 'About kicks');
});

test('the free library searches, credits and imports; other licences are refused', async (t) => {
  let license = 'by';
  const { phone, calls } = await start(t, {
    answer: (url) => (url.includes('/audio/?') ? json({ page_count: 3, results: [TRACK] }) : url.startsWith('https://cdn') ? new Response(MP3) : json({ ...TRACK, license })),
  });
  const a = await phone();
  const found = (await a('GET', '/v1/samples?q=rain%20%26')).data;
  assert.equal(found.items[0].license, 'CC BY 4.0');
  assert.equal(found.more, true);
  assert.match(calls[0].url, /q=rain\+%26&/);
  const j = await a.job('library', { id: ID });
  assert.equal(j.info.credit, TRACK.attribution);
  assert.ok(Math.abs(seconds((await a('GET', `/v1/jobs/${j.id}/audio`)).data) - 4) < 0.1);
  license = 'by-nc';
  assert.equal((await a.job('library', { id: ID })).status, 'failed');
  assert.equal((await a.job('library', { id: '../../x' })).status, 'failed');
});

test('YouTube: only the video id reaches the downloader, rights are required, the cut is exact', async (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'ytdlp-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(path.join(dir, 'a.mp3'), MP3);
  // Stands in for the yt-dlp program: records its arguments and "downloads" a tone.
  const tool = path.join(dir, 'yt-dlp');
  writeFileSync(tool, `#!/usr/bin/env node
const fs = require('fs'); const a = process.argv.slice(2);
if (a[0] === '--version') process.exit(0);
fs.writeFileSync('${dir}/args', JSON.stringify(a));
fs.copyFileSync('${dir}/a.mp3', a[a.indexOf('-o') + 1].replace('%(ext)s', 'mp3'));
console.log(JSON.stringify({ title: 'Tone', uploader: 'Lab', duration: 12 }));`);
  chmodSync(tool, 0o755);
  const { phone } = await start(t, { env: { YTDLP_PATH: tool } });
  const a = await phone();
  const input = { link: 'https://youtu.be/dQw4w9WgXcQ?si=--exec', start: 2, seconds: 5, rights: true };
  assert.equal((await a.job('youtube', { ...input, rights: false })).status, 'failed');
  assert.equal((await a.job('youtube', { ...input, link: 'https://evil.example/watch?v=dQw4w9WgXcQ' })).status, 'failed');
  const j = await a.job('youtube', input);
  assert.equal(j.status, 'done', j.error);
  assert.equal(j.info.title, 'Tone');
  assert.deepEqual(JSON.parse(readFileSync(`${dir}/args`)).slice(-2), ['--', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ']);
  assert.ok(Math.abs(seconds((await a('GET', `/v1/jobs/${j.id}/audio`)).data) - 5) < 0.01);
  const off = await start(t, { env: { YTDLP_PATH: tool, DAWBOT_YOUTUBE: '0' } });
  assert.equal((await (await off.phone()).job('youtube', input)).http, 503);
});

test('YouTube link forms', () => {
  for (const l of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ', 'https://music.youtube.com/watch?v=dQw4w9WgXcQ']) assert.equal(youtubeId(l), 'dQw4w9WgXcQ', l);
  for (const l of ['https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com/playlist?list=1', 'nope', 'https://youtu.be/short']) assert.equal(youtubeId(l), null, l);
});

test('hum: a real recording becomes notes; junk is refused', async (t) => {
  const { phone } = await start(t);
  const a = await phone();
  const m4a = path.join(os.tmpdir(), `hum-${process.pid}.m4a`);
  tone(1, '-c:a', 'aac', '-y', m4a, '-f', 'null');
  const r = await a('POST', '/v1/hum', readFileSync(m4a));
  rmSync(m4a);
  assert.deepEqual(r.data.notes.map((n) => n.pitch), [69]);
  assert.equal((await a('POST', '/v1/hum', Buffer.from('#EXTM3U\nhttps://example.com/x'))).status, 422);
});

test('email sign-in moves a second phone to the same backup', async (t) => {
  const { phone, calls, call } = await start(t, { answer: () => json({ messageId: '1' }, 201) });
  const code = () => /\d{6}/.exec(calls.at(-1).body.subject)[0];
  const [a, b] = [await phone(), await phone()];
  await a('POST', '/v1/account/email', { email: 'Me@Example.com' });
  assert.equal((await a('POST', '/v1/account/verify', { email: 'me@example.com', code: 'x' })).status, 400);
  assert.equal((await b('POST', '/v1/account/verify', { email: 'me@example.com', code: code() })).status, 400, 'a code only works on the phone that asked');
  const one = call((await a('POST', '/v1/account/verify', { email: 'me@example.com', code: code() })).data.token);
  assert.equal((await a('GET', '/v1/account')).status, 401, 'the old token stops working');
  assert.equal((await one('PUT', '/v1/state', { rev: 0, state: { xp: 5 } })).data.rev, 1);
  assert.equal((await one('PUT', '/v1/files/abcdefgh.wav', Buffer.from('sound'))).status, 200);
  assert.equal((await b('PUT', '/v1/files/abcdefgh.wav', Buffer.from('sound'))).status, 403);

  await b('POST', '/v1/account/email', { email: 'me@example.com' });
  const two = call((await b('POST', '/v1/account/verify', { email: 'me@example.com', code: code() })).data.token);
  assert.deepEqual((await two('GET', '/v1/state')).data, { rev: 1, state: { xp: 5 } });
  assert.deepEqual((await two('GET', '/v1/files')).data.names, ['abcdefgh.wav']);
  assert.equal((await two('GET', '/v1/files/abcdefgh.wav')).data.toString(), 'sound');
  assert.equal((await two('PUT', '/v1/state', { rev: 1, state: { xp: 6 } })).data.rev, 2);
  assert.equal((await one('PUT', '/v1/state', { rev: 1, state: { xp: 7 } })).status, 409);
  assert.equal((await two('GET', '/v1/files/..%2f..%2fdawbot.db')).status, 404);

  assert.equal((await two('DELETE', '/v1/account')).status, 200);
  assert.equal((await one('GET', '/v1/state')).status, 401);
});

test('codes expire and stop after five wrong tries', () => {
  let now = 1e12;
  const s = openStore(null, () => now);
  const { id } = s.createUser();
  let code = s.startSignIn(id, 'a@b.co');
  now += 11 * 60_000;
  assert.equal(s.finishSignIn(id, 'a@b.co', code), null);
  code = s.startSignIn(id, 'a@b.co');
  for (let i = 0; i < 5; i++) assert.equal(s.finishSignIn(id, 'a@b.co', 'nope'), null);
  assert.equal(s.finishSignIn(id, 'a@b.co', code), null);
});

test('phone tokens cannot use the raw model route, and unset services say so', async (t) => {
  const { phone, call } = await start(t, { env: { ELEVENLABS_API_KEY: '', OPENAI_API_KEY: '' } });
  const a = await phone();
  assert.equal((await a('POST', '/v1/messages', {})).status, 401);
  assert.equal((await a.job('music', {})).http, 503);
  assert.equal((await a.job('constructor', {})).http, 400);
  assert.equal((await call()('GET', '/v1/state')).status, 401);
  const { features } = (await call()('GET', '/v1/status')).data;
  assert.equal(features.music, false);
  assert.equal(features.hum, true);
});
