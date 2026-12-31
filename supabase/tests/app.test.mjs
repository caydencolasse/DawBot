// Runs the real backend against a real Postgres. Only the paid or remote services and the storage bucket are stood in for.
// TEST_DATABASE_URL must be an empty throwaway database: these tests drop the dawbot schema in it.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import postgres from 'postgres';
import { createApp } from '../functions/dawbot/app.mjs';
import { createStorage } from '../functions/dawbot/storage.mjs';
import { youtubeId } from '../functions/dawbot/providers.mjs';

const sql = postgres(process.env.TEST_DATABASE_URL, { max: 4, onnotice() {} });
before(async () => {
  await sql.unsafe(`drop schema if exists dawbot cascade; drop schema if exists storage cascade; create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;`);
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).sort()) await sql.unsafe(readFileSync(new URL(f, dir), 'utf8'));
});
after(() => sql.end());

const tone = (seconds, ...codec) => new Uint8Array(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=440:duration=${seconds}`, ...codec, '-'], { maxBuffer: 1e9 }).stdout);
const MP3 = tone(12, '-ar', '44100', '-ac', '2', '-f', 'mp3');
const WAV = tone(1, '-f', 'wav');
const answerJson = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ID = '11111111-2222-3333-4444-555555555555';
const TRACK = { id: ID, title: 'Rain', creator: 'Ann', url: 'https://cdn.example/rain.mp3', duration: 4000, filetype: 'mp3', license: 'by', license_version: '4.0', attribution: '"Rain" by Ann is licensed under CC BY 4.0.' };
const KEYS = { ELEVENLABS_API_KEY: 'el-secret', OPENAI_API_KEY: 'oa-secret', BREVO_API_KEY: 'br-secret', DAWBOT_MAIL_FROM: 'hi@example.com', DAWBOT_NEW_PHONES_PER_ADDRESS: '1000' };

function start({ env = {}, answer = () => answerJson({}, 500) } = {}) {
  const calls = [];
  const bucket = new Map();
  const working = new Set();
  // The bucket speaks Storage's own HTTP, so the storage code is tested too.
  const storage = createStorage({ url: 'http://project', key: 'sb_secret_x', fetchImpl: async (url, { method = 'GET', headers, body } = {}) => {
    assert.equal(headers.apikey, 'sb_secret_x');
    const path = url.split('/object/dawbot/')[1];
    if (method === 'POST') { bucket.set(path, new Uint8Array(body)); return answerJson({}); }
    if (method === 'DELETE') { for (const p of JSON.parse(body).prefixes) bucket.delete(p); return answerJson([]); }
    return bucket.has(path) ? new Response(bucket.get(path)) : answerJson({ error: 'not_found' }, 400);
  } });
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url: String(url), headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    return answer(String(url), calls.at(-1));
  };
  const app = createApp({ env: { ...KEYS, ...env }, sql, storage, fetchImpl, background: (p) => { working.add(p); p.finally(() => working.delete(p)); } });
  const call = (token, extra = {}) => async (method, route, body) => {
    const raw = body instanceof Uint8Array;
    const res = await app(new Request(`http://edge/dawbot${route}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...extra }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) }));
    const type = res.headers.get('content-type');
    return { status: res.status, type, headers: res.headers, data: type?.includes('json') ? await res.json() : new Uint8Array(await res.arrayBuffer()) };
  };
  const as = (token) => {
    const api = call(token);
    api.token = token;
    api.done = async (id) => {
      for (;;) {
        const j = (await api('GET', `/v1/jobs/${id}`)).data;
        if (j.status !== 'working') return { ...j, id };
        await new Promise((r) => setTimeout(r, 10));
      }
    };
    api.job = async (kind, input) => {
      const made = await api('POST', '/v1/jobs', { kind, input });
      return made.status === 202 ? api.done(made.data.id) : { ...made.data, http: made.status };
    };
    return api;
  };
  const phone = async () => as((await call()('POST', '/v1/account')).data.token);
  const computer = async (api) => {
    const { code } = (await api('POST', '/v1/link')).data;
    const claimed = await call()('POST', '/v1/link/claim', { code: code.toLowerCase(), name: 'Studio Mac' });
    assert.equal(claimed.status, 201);
    const c = as(claimed.data.token);
    await c('GET', '/v1/computer');
    return c;
  };
  return { call, as, phone, computer, calls, bucket, settle: () => Promise.all(working) };
}
const wavInfo = (b) => { const v = new DataView(b.buffer, b.byteOffset); return { channels: v.getUint16(22, true), rate: v.getUint32(24, true), seconds: v.getUint32(40, true) / v.getUint32(28, true) }; };

test('status shows what has keys, and answers any web origin', async () => {
  const { call } = start({ env: { OPENAI_API_KEY: '', BREVO_API_KEY: '' } });
  const res = await call()('GET', '/v1/status');
  assert.deepEqual(res.data.features, { music: true, sound: true, speech: true, midi: false, coach: false, library: true, email: false, youtube: false });
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal((await call()('OPTIONS', '/v1/state')).status, 204);
  assert.equal((await call('dbt_wrong')('GET', '/v1/account')).status, 401);
});

test('music comes back as a WAV of exactly the bars asked for', async () => {
  const { phone, calls } = start({ answer: () => new Response(MP3) });
  const api = await phone();
  const job = await api.job('music', { prompt: 'Warm pads', bpm: 120, bars: 4, key: 'A minor' });
  assert.equal(job.status, 'done', job.error);
  assert.equal(calls[0].body.music_length_ms, 8000);
  assert.equal(calls[0].body.force_instrumental, true);
  assert.equal(calls[0].headers['xi-api-key'], 'el-secret');
  const audio = await api('GET', `/v1/jobs/${job.id}/audio`);
  assert.equal(audio.type, 'audio/wav');
  assert.deepEqual(wavInfo(audio.data), { channels: 2, rate: 44100, seconds: 8 });
  assert.ok(new Int16Array(audio.data.slice(44).buffer).some((s) => Math.abs(s) > 1000), 'has sound in it');
  assert.equal((await (await phone())('GET', `/v1/jobs/${job.id}`)).status, 404, 'other people cannot open it');
});

test('a failed job costs nothing and hides the provider message', async () => {
  let ok = false;
  const { phone } = start({ env: { DAWBOT_LIMIT_SOUND: '1' }, answer: () => (ok ? new Response(MP3) : answerJson({ detail: { status: 'quota_exceeded', message: 'account 123' } }, 401)) });
  const api = await phone();
  const input = { prompt: 'door', seconds: 2 };
  const failed = await api.job('sound', input);
  assert.equal(failed.error, 'The audio generator is not available right now.');
  ok = true;
  assert.equal((await api.job('sound', input)).status, 'done');
  assert.equal((await api.job('sound', input)).http, 429);
});

test('the limit holds when many requests arrive together', async () => {
  const { phone, settle } = start({ env: { DAWBOT_LIMIT_SEARCH: '3' }, answer: () => answerJson({ results: [] }) });
  const api = await phone();
  const all = await Promise.all(Array.from({ length: 8 }, () => api('GET', '/v1/samples?q=rain')));
  assert.equal(all.filter((r) => r.status === 200).length, 3);
  await settle();
});

test('the same narration is only paid for once', async () => {
  const { phone, calls } = start({ answer: () => new Response(MP3) });
  const words = `Lesson one ${Math.random()}`;
  const a = await (await phone()).job('speech', { text: words });
  const other = await phone();
  const b = await other.job('speech', { text: words });
  assert.equal(a.status, 'done');
  assert.equal(b.status, 'done');
  assert.equal(calls.length, 1);
  assert.equal((await other('GET', `/v1/jobs/${b.id}/audio`)).data.length, MP3.length);
});

test('MIDI is cleaned to the clip', async () => {
  const notes = [{ pitch: 60, start: 0, length: 99, velocity: 300 }, { pitch: 200, start: 0, length: 1, velocity: 90 }, { pitch: 62, start: 9, length: 1, velocity: 90 }];
  const { phone } = start({ answer: () => answerJson({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ title: 'Lead', notes }) }] }] }) });
  const job = await (await phone()).job('midi', { prompt: 'happy', part: 'melody', key: 'C major', bpm: 100, bars: 2 });
  assert.deepEqual(job.info.notes, [{ pitch: 60, start: 0, length: 8, velocity: 127 }]);
});

test('the coach answers through the shared contract', async () => {
  const reply = { answer: 'Freeze it.', steps: [], midi: null, plugin_chain: [], needs_web: false };
  const { phone } = start({ answer: () => answerJson({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(reply), annotations: [{ type: 'file_citation', file_id: 'f', filename: 'Live.pdf' }] }] }] }) });
  const job = await (await phone()).job('coach', { question: 'Freeze?', daw: 'Live 12', history: [] });
  assert.match(job.info.answer, /^Freeze it\./);
  assert.equal(job.info.source_type, 'manual');
});

test('library lists usable formats, keeps the credit and refuses anything that is not audio', async () => {
  let file = MP3;
  const { phone } = start({ answer: (url) => (url.includes('cdn.example') ? new Response(file) : url.includes(ID) ? answerJson(TRACK) : answerJson({ page_count: 3, results: [TRACK, { ...TRACK, id: 'x', filetype: 'ogg' }] })) });
  const api = await phone();
  const found = (await api('GET', '/v1/samples?q=rain')).data;
  assert.equal(found.items.length, 1);
  assert.equal(found.more, true);
  const job = await api.job('library', { id: ID });
  assert.equal(job.type, 'mp3');
  assert.equal(job.info.credit, TRACK.attribution);
  file = new TextEncoder().encode('<html>not audio</html>');
  assert.match((await api.job('library', { id: ID })).error, /format/);
});

test('email sign-in joins phones, moves computers along and removes the throwaway account', async () => {
  const { phone, computer, calls, bucket } = start({ answer: () => answerJson({}) });
  const email = `ann${Date.now()}@example.com`;
  const signIn = async (api) => {
    assert.equal((await api('POST', '/v1/account/email', { email })).status, 200);
    const code = /\d{6}/.exec(calls.at(-1).body.subject)[0];
    assert.equal((await api('POST', '/v1/account/verify', { email, code: code === '000000' ? '111111' : '000000' })).status, 400);
    return (await api('POST', '/v1/account/verify', { email, code })).data.token;
  };
  const { as } = start();
  const one = await phone();
  const first = as(await signIn(one));
  assert.equal((await one('GET', '/v1/account')).status, 401, 'the old token is gone');
  await first('PUT', '/v1/state', { rev: 0, state: { a: 1 } });
  const two = await phone();
  const mac = await computer(two);
  assert.equal((await two('PUT', '/v1/files/recording-1.wav', WAV)).status, 200);
  assert.equal(bucket.size, 1);
  const second = as(await signIn(two));
  assert.deepEqual((await second('GET', '/v1/state')).data, { rev: 1, state: { a: 1 } });
  assert.equal(bucket.size, 0);
  assert.equal((await mac('GET', '/v1/computer')).data.rev, 1);
  assert.equal((await second('GET', '/v1/account')).data.computers[0].name, 'Studio Mac');
});

test('a code stops working after five wrong tries', async () => {
  const { phone, calls } = start({ answer: () => answerJson({}) });
  const api = await phone();
  const email = `bob${Date.now()}@example.com`;
  await api('POST', '/v1/account/email', { email });
  const code = /\d{6}/.exec(calls.at(-1).body.subject)[0];
  for (let i = 0; i < 5; i++) await api('POST', '/v1/account/verify', { email, code: 'wrong' });
  assert.equal((await api('POST', '/v1/account/verify', { email, code })).status, 400);
});

test('backup needs an email or a computer, refuses stale saves and respects the size limit', async () => {
  const { phone, computer } = start({ env: { DAWBOT_BACKUP_MB: String(150_000 / 1048576) } });
  const api = await phone();
  assert.equal((await api('PUT', '/v1/files/recording-1.wav', WAV)).status, 403);
  await computer(api);
  assert.equal((await api('PUT', '/v1/files/recording-1.wav', WAV)).status, 200);
  assert.equal((await api('PUT', '/v1/files/recording-1.wav', WAV)).status, 200, 'replacing counts once');
  assert.equal((await api('PUT', '/v1/files/recording-2.wav', WAV)).status, 413);
  assert.equal((await api('PUT', '/v1/files/..%2Fx.wav', WAV)).status, 404);
  assert.deepEqual((await api('GET', '/v1/files/recording-1.wav')).data, WAV);
  assert.equal((await (await phone())('GET', '/v1/files/recording-1.wav')).status, 404);
  assert.equal((await api('PUT', '/v1/state', { rev: 0, state: { a: 1 } })).data.rev, 1);
  assert.equal((await api('PUT', '/v1/state', { rev: 0, state: { a: 2 } })).status, 409);
  assert.equal((await api('PUT', '/v1/state', { rev: 1, state: { a: 3 } })).data.rev, 2);
});

test('a computer fetches the clip it is asked for, and can do nothing else', async () => {
  const { phone, computer, call } = start();
  const api = await phone();
  const input = { link: 'https://youtu.be/dQw4w9WgXcQ?si=abc', start: 5, seconds: 10, rights: true };
  assert.match((await api.job('youtube', input)).error.message, /DAWbot Sync/);
  const mac = await computer(api);
  assert.equal((await api('GET', '/v1/status')).data.features.youtube, true);
  assert.equal((await api.job('youtube', { ...input, rights: false })).http, 400);
  const { id } = (await api('POST', '/v1/jobs', { kind: 'youtube', input })).data;
  const other = await computer(await phone());
  assert.equal((await other('GET', '/v1/computer')).data.job, null);
  const { job } = (await mac('GET', '/v1/computer')).data;
  assert.deepEqual(job, { id, input: { id: 'dQw4w9WgXcQ', start: 5, seconds: 10 } });
  assert.equal((await mac('GET', '/v1/computer')).data.job, null, 'handed out once');
  assert.equal((await other('PUT', `/v1/jobs/${id}/audio`, WAV)).status, 404);
  assert.equal((await mac('PUT', `/v1/jobs/${id}/audio`, WAV)).status, 200);
  await mac('POST', `/v1/jobs/${id}/result`, { seconds: 10, title: 'Clip', credit: 'Ann' });
  const done = await api.done(id);
  assert.deepEqual(done.info, { seconds: 10, title: 'Clip', credit: 'Ann' });
  assert.deepEqual((await api('GET', `/v1/jobs/${id}/audio`)).data, WAV);
  for (const [m, r] of [['PUT', '/v1/state'], ['DELETE', '/v1/account'], ['POST', '/v1/jobs'], ['POST', '/v1/link'], ['PUT', '/v1/files/recording-1.wav']]) assert.equal((await mac(m, r, {})).status, 404, `${m} ${r}`);
  const { computers } = (await api('GET', '/v1/account')).data;
  await api('DELETE', `/v1/computers/${computers[0].id}`);
  assert.equal((await mac('GET', '/v1/computer')).status, 401);
  assert.equal((await call()('POST', '/v1/link/claim', { code: 'ABCD-EFGH' })).status, 400);
});

test('work that was cut off fails, once, and is given back', async () => {
  const { phone } = start({ env: { DAWBOT_LIMIT_SOUND: '1' }, answer: (url) => (url.includes('sound') ? new Promise(() => {}) : answerJson({})) });
  const api = await phone();
  const { id } = (await api('POST', '/v1/jobs', { kind: 'sound', input: { prompt: 'x', seconds: 1 } })).data;
  await sql`update dawbot.jobs set at = now() - interval '3 minutes' where id = ${id}`;
  await Promise.all([api('GET', `/v1/jobs/${id}`), api('GET', `/v1/jobs/${id}`)]);
  assert.match((await api('GET', `/v1/jobs/${id}`)).data.error, /too long/);
  const used = await sql`select n from dawbot.usage where kind = 'sound' and who = (select user_id::text from dawbot.jobs where id = ${id})`;
  assert.equal(used[0].n, 0);
});

test('deleting the account removes everything of it', async () => {
  const { phone, computer, bucket } = start();
  const api = await phone();
  await computer(api);
  await api('PUT', '/v1/files/recording-1.wav', WAV);
  await api('PUT', '/v1/state', { rev: 0, state: {} });
  assert.equal((await api('DELETE', '/v1/account')).status, 200);
  assert.equal(bucket.size, 0);
  assert.equal((await api('GET', '/v1/account')).status, 401);
});

test('new phones are limited per network address', async () => {
  const { call } = start({ env: { DAWBOT_NEW_PHONES_PER_ADDRESS: '1' } });
  const from = call(null, { 'cf-connecting-ip': `10.0.0.${Math.random()}` });
  assert.equal((await from('POST', '/v1/account')).status, 201);
  assert.equal((await from('POST', '/v1/account')).status, 429);
});

test('YouTube links give an id and nothing else', () => {
  for (const l of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'youtu.be/dQw4w9WgXcQ', 'https://m.youtube.com/shorts/dQw4w9WgXcQ']) assert.equal(youtubeId(l), 'dQw4w9WgXcQ');
  for (const l of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'https://youtube.com/watch?v=--exec', 'nope']) assert.equal(youtubeId(l), null);
});
