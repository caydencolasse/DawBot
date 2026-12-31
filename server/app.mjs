// The DAWbot phone app's API: accounts, creation jobs, samples, hum-to-MIDI and backup.
// Slow work runs as a job the phone checks on, so a locked phone or a short network drop loses nothing.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createProviders, fail, text } from './providers.mjs';
import { openStore } from './store.mjs';

// Per person per day. Each can be changed with DAWBOT_LIMIT_<NAME>, e.g. DAWBOT_LIMIT_MUSIC=20.
const LIMITS = { music: 10, sound: 30, speech: 60, midi: 40, coach: 50, youtube: 15, library: 60, search: 60, hum: 60, email: 5 };
const JOB_LIFE = 60 * 60_000;
const USER_FILES_MAX = 1024 * 1024 * 1024;
const TYPES = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', webm: 'audio/webm' };
const FILE_NAME = /^[a-z0-9-]{8,64}\.(wav|mp3|m4a|webm)$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;

async function readBody(req, max) {
  if (Number(req.headers['content-length']) > max) throw fail('That is too large.', 413);
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > max) throw fail('That is too large.', 413);
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}
async function readJson(req, max = 64 * 1024) {
  let body;
  try { body = JSON.parse((await readBody(req, max)).toString('utf8')); } catch (e) {
    if (e.safe) throw e;
    throw fail('Invalid JSON', 400);
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw fail('Invalid request', 400);
  return body;
}

export async function createApp({ env = process.env, dataDir = env.DAWBOT_DATA_DIR || './dawbot-data', providers, coach, store } = {}) {
  providers ??= createProviders({ env, coach });
  store ??= openStore(dataDir);
  const speechDir = path.join(dataDir, 'speech');
  await mkdir(speechDir, { recursive: true });
  const features = await providers.features();
  const limit = (kind) => Number(env[`DAWBOT_LIMIT_${kind.toUpperCase()}`] ?? LIMITS[kind]);
  // A ceiling on what everyone together can spend in a day, whatever happens.
  const everyone = Number(env.DAWBOT_EVERYONE_FACTOR ?? 25);
  const newPerAddress = Number(env.DAWBOT_NEW_PHONES_PER_ADDRESS ?? 20);
  const jobs = new Map(); // id -> { user, kind, status, info, audio, type, error, at }

  const sweep = setInterval(() => {
    for (const [id, j] of jobs) if (j.status !== 'working' && Date.now() - j.at > JOB_LIFE) jobs.delete(id);
  }, 60_000);
  sweep.unref();

  function take(user, kind) {
    if (!store.take(user.id, kind, limit(kind))) throw fail("You've reached today's limit for this. It resets at midnight UTC.", 429);
    if (!store.take('everyone', kind, limit(kind) * everyone)) {
      store.giveBack(user.id, kind);
      throw fail('DAWbot is at capacity for today. Try again tomorrow.', 503);
    }
  }
  function giveBack(user, kind) {
    store.giveBack(user.id, kind);
    store.giveBack('everyone', kind);
  }

  async function startJob(user, kind, input) {
    if (!Object.hasOwn(providers.makers, kind)) throw fail('Unknown job', 400);
    if (!features[kind]) throw fail('This is not set up on the DAWbot server yet.', 503);
    const id = randomUUID();
    const job = { user: user.id, kind, status: 'working', at: Date.now() };

    // The same words are only ever generated once: lesson narration is shared by everyone.
    let cache = null;
    if (kind === 'speech') {
      cache = path.join(speechDir, `${createHash('sha256').update(`${env.ELEVENLABS_VOICE_ID ?? ''}|${text(input.text, 'text', 700)}`).digest('hex')}.mp3`);
      const saved = await readFile(cache).catch(() => null);
      if (saved) {
        jobs.set(id, { ...job, status: 'done', audio: saved, type: 'mp3', info: {} });
        return id;
      }
    }
    if ([...jobs.values()].filter((j) => j.user === user.id && j.status === 'working').length >= 3) throw fail('Three things are already being made. Wait for one to finish.', 429);
    take(user, kind);
    jobs.set(id, job);
    providers.makers[kind](input).then(
      async (done) => {
        Object.assign(job, done, { status: 'done', at: Date.now() });
        if (cache) {
          await writeFile(`${cache}.${id}`, done.audio);
          await rename(`${cache}.${id}`, cache);
        }
      },
    ).catch((e) => {
      if (job.status === 'done') return console.error('[speech cache]', e.message);
      giveBack(user, kind);
      // The coach marks its own messages with a status; anything else is a bug and stays in the log.
      if (!e.status) console.error(`[job ${kind}]`, e);
      Object.assign(job, { status: 'failed', error: e.status ? e.message : 'Something went wrong. Try again.', at: Date.now() });
    });
    return id;
  }

  const userDir = (user) => path.join(dataDir, 'files', user.id);
  const removeFiles = (id) => rm(path.join(dataDir, 'files', id), { recursive: true, force: true });

  async function route(req, url, reply) {
    const { pathname } = url;
    const at = `${req.method} ${pathname}`;
    if (at === 'GET /v1/status') return reply(200, { features });

    if (at === 'POST /v1/account') {
      const address = env.TRUST_PROXY === '1' ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() : req.socket.remoteAddress;
      const who = `address:${createHash('sha256').update(String(address)).digest('hex').slice(0, 32)}`;
      if (!store.take(who, 'new', newPerAddress)) throw fail('Too many new phones from this network today.', 429);
      return reply(201, { token: store.createUser().token });
    }

    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const user = token ? store.userFor(token) : null;
    if (!user) throw fail('Please sign in again.', 401);

    switch (at) {
      case 'GET /v1/account':
        return reply(200, { email: user.email });
      case 'DELETE /v1/account':
        for (const [id, j] of jobs) if (j.user === user.id) jobs.delete(id);
        store.deleteUser(user.id);
        await removeFiles(user.id);
        return reply(200, { ok: true });
      case 'POST /v1/account/signout':
        store.signOut(token);
        return reply(200, { ok: true });
      case 'POST /v1/account/email': {
        if (!features.email) throw fail('Email sign-in is not set up on the DAWbot server yet.', 503);
        const email = text((await readJson(req)).email, 'email', 254).toLowerCase();
        if (!EMAIL.test(email)) throw fail('That email looks incomplete.', 400);
        // Counted per address too, so nobody's inbox can be flooded from many phones.
        const inbox = { id: `mail:${createHash('sha256').update(email).digest('hex')}` };
        if (!store.take(inbox.id, 'email', limit('email'))) throw fail('Too many codes were sent to that address today.', 429);
        take(user, 'email');
        await providers.mailCode(email, store.startSignIn(user.id, email));
        return reply(200, { ok: true });
      }
      case 'POST /v1/account/verify': {
        const body = await readJson(req);
        const email = text(body.email, 'email', 254).toLowerCase();
        const signedIn = store.finishSignIn(user.id, email, text(body.code, 'code', 12).replace(/\s/g, ''));
        if (!signedIn) throw fail('That code is wrong or has expired.', 400);
        store.signOut(token);
        // The throwaway account this phone started with is no longer needed.
        if (signedIn.id !== user.id && !user.email) {
          store.deleteUser(user.id);
          await removeFiles(user.id);
        }
        return reply(200, { token: signedIn.token, email });
      }
      case 'POST /v1/jobs': {
        const body = await readJson(req, 512 * 1024);
        if (typeof body.input !== 'object' || body.input === null) throw fail('Invalid request', 400);
        return reply(202, { id: await startJob(user, body.kind, body.input) });
      }
      case 'GET /v1/samples': {
        if (!features.library) throw fail('The sample library is not set up on the DAWbot server yet.', 503);
        const words = text(url.searchParams.get('q') ?? '', 'search', 100);
        const page = Math.min(5, Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1));
        take(user, 'search');
        return reply(200, await providers.search(words, page));
      }
      case 'POST /v1/hum': {
        if (!features.hum) throw fail('Hum to MIDI is not set up on the DAWbot server yet.', 503);
        take(user, 'hum');
        const recording = await readBody(req, 12 * 1024 * 1024);
        if (!recording.length) throw fail('The recording is empty.', 400);
        return reply(200, await providers.hum(recording));
      }
      case 'GET /v1/state':
        return reply(200, store.getState(user.id));
      case 'PUT /v1/state': {
        const body = await readJson(req, 4 * 1024 * 1024);
        if (!Number.isInteger(body.rev) || body.rev < 0 || typeof body.state !== 'object' || body.state === null) throw fail('Invalid request', 400);
        const rev = store.putState(user.id, body.rev, body.state);
        return rev === null ? reply(409, { error: { message: 'Changed on another phone.' } }) : reply(200, { rev });
      }
      case 'GET /v1/files':
        return reply(200, { names: (await readdir(userDir(user)).catch(() => [])).filter((n) => FILE_NAME.test(n)) });
    }

    const job = /^\/v1\/jobs\/([0-9a-f-]{36})(\/audio)?$/.exec(pathname);
    if (job && req.method === 'GET') {
      const j = jobs.get(job[1]);
      if (!j || j.user !== user.id) throw fail('That is no longer available. Make it again.', 404);
      if (!job[2]) return reply(200, { status: j.status, error: j.error, info: j.info, type: j.type });
      if (!j.audio) throw fail('Not ready yet.', 404);
      return reply(200, j.audio, TYPES[j.type]);
    }

    const file = /^\/v1\/files\/([^/]+)$/.exec(pathname);
    if (file && FILE_NAME.test(file[1])) {
      const dir = userDir(user);
      const full = path.join(dir, file[1]);
      if (req.method === 'GET') {
        const data = await readFile(full).catch(() => null);
        if (!data) throw fail('That file is not in your backup.', 404);
        return reply(200, data, TYPES[file[1].split('.').pop()]);
      }
      if (req.method === 'DELETE') {
        await rm(full, { force: true });
        return reply(200, { ok: true });
      }
      if (req.method === 'PUT') {
        if (!user.email) throw fail('Sign in to back up.', 403);
        const data = await readBody(req, 60 * 1024 * 1024);
        await mkdir(dir, { recursive: true });
        let total = data.length;
        for (const n of await readdir(dir)) total += (await stat(path.join(dir, n)).catch(() => ({ size: 0 }))).size;
        if (total > USER_FILES_MAX) throw fail('Your backup is full.', 413);
        const part = path.join(dir, `.${randomUUID()}`);
        await writeFile(part, data);
        await rename(part, full);
        return reply(200, { ok: true });
      }
    }
    throw fail('Not found', 404);
  }

  return {
    features,
    async handle(req, res) {
      // Requests carry a token, never cookies, so any web origin may call this.
      res.setHeader('access-control-allow-origin', '*');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' });
        return res.end();
      }
      const reply = (status, body, type) => {
        const data = type ? body : JSON.stringify(body);
        res.writeHead(status, { 'content-type': type ?? 'application/json', 'content-length': Buffer.byteLength(data), 'cache-control': 'no-store' });
        res.end(data);
      };
      try {
        await route(req, new URL(req.url, 'http://x'), reply);
      } catch (e) {
        if (!e.safe) console.error('[app]', e);
        if (!res.headersSent) reply(e.safe ? e.status : 500, { error: { message: e.safe ? e.message : 'Something went wrong. Try again.' } });
        if (e.status === 413) req.destroy();
      }
    },
    close() {
      clearInterval(sweep);
      store.close();
    },
  };
}
