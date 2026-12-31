// The DAWbot phone app's backend: accounts, creation jobs, samples, backup and linked computers.
// Slow work runs as a job the phone checks on, so a locked phone or a short network drop loses nothing.
import { Buffer } from 'node:buffer';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { askCoach } from './coach.mjs';
import { createProviders, fail, readAll, text, youtubeInput } from './providers.mjs';

// Per person per day. Each can be changed with a secret named DAWBOT_LIMIT_<NAME>, e.g. DAWBOT_LIMIT_MUSIC=20.
const LIMITS = { music: 10, sound: 30, speech: 60, midi: 40, coach: 50, youtube: 15, library: 60, search: 60, email: 5, link: 20 };
const MB = 1024 * 1024;
const FILE_MAX = 50 * MB;
const TYPES = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', webm: 'audio/webm' };
const FILE_NAME = /^[a-z0-9-]{8,64}\.(wav|mp3|m4a|webm)$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i;
const LINK_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // none that look alike
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400' };
// All a linked computer may do: read this person's work and hand in clips it fetched for them.
const COMPUTER_MAY = /^(GET \/v1\/(computer|state|files|files\/[^/]+)|(PUT|POST) \/v1\/jobs\/[0-9a-f-]{36}\/(audio|result)|POST \/v1\/account\/signout)$/;

const sha = (s) => createHash('sha256').update(s).digest('hex');
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

async function readBody(req, max) {
  if (Number(req.headers.get('content-length')) > max) throw fail('That is too large.', 413);
  return readAll(req.body, max);
}
async function readJson(req, max = 64 * 1024) {
  let body;
  try { body = JSON.parse(new TextDecoder().decode(await readBody(req, max))); } catch (e) {
    if (e.safe) throw e;
    throw fail('Invalid JSON', 400);
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw fail('Invalid request', 400);
  return body;
}

export function createApp({ env, sql, storage, background, fetchImpl = fetch, providers }) {
  providers ??= createProviders({ env, fetchImpl, coach: (request) => askCoach(request, { apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL || 'gpt-6.2-sol', fetchImpl }) });
  const { features } = providers;
  const limit = (kind) => Number(env[`DAWBOT_LIMIT_${kind.toUpperCase()}`] ?? LIMITS[kind]);
  // A ceiling on what everyone together can spend in a day, whatever happens.
  const everyone = Number(env.DAWBOT_EVERYONE_FACTOR ?? 25);
  const newPerAddress = Number(env.DAWBOT_NEW_PHONES_PER_ADDRESS ?? 20);
  const userFilesMax = Number(env.DAWBOT_BACKUP_MB ?? 200) * MB;

  // Counts one use of `kind` today. False, without counting, when `max` is already reached.
  async function count(who, kind, max) {
    if (max < 1) return false;
    const rows = await sql`insert into dawbot.usage as u (who, day, kind, n) values (${who}, (now() at time zone 'utc')::date, ${kind}, 1)
      on conflict (who, day, kind) do update set n = u.n + 1 where u.n < ${max} returning n`;
    return rows.length === 1;
  }
  const uncount = (whos, kind, day) => sql`update dawbot.usage set n = n - 1
    where who in ${sql(whos)} and kind = ${kind} and n > 0 and day = coalesce(${day ?? null}::date, (now() at time zone 'utc')::date)`;
  async function take(user, kind) {
    if (!await count(user, kind, limit(kind))) throw fail("You've reached today's limit for this. It resets at midnight UTC.", 429);
    if (!await count('everyone', kind, limit(kind) * everyone)) {
      await uncount([user], kind);
      throw fail('DAWbot is at capacity for today. Try again tomorrow.', 503);
    }
  }
  async function perAddress(req, kind, max, message) {
    const address = req.headers.get('cf-connecting-ip') ?? (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
    if (!await count(`address:${sha(address).slice(0, 32)}`, kind, max)) throw fail(message, 429);
  }

  async function newToken(user, kind = 'phone', name = null, db = sql) {
    const token = `dbt_${randomBytes(32).toString('base64url')}`;
    await db`insert into dawbot.tokens (hash, user_id, kind, name) values (${sha(token)}, ${user}, ${kind}, ${name})`;
    return token;
  }
  async function deleteUser(id) {
    const files = await sql`select 'files/' || user_id || '/' || name as path from dawbot.files where user_id = ${id}
      union all select audio from dawbot.jobs where user_id = ${id} and audio like 'jobs/%'`;
    // Files first: if storage fails, the person can ask again.
    await storage.remove(files.map((f) => f.path));
    await sql`delete from dawbot.users where id = ${id}`;
  }
  const computersOf = (user) => sql`select id, name, seen, seen > now() - interval '90 seconds' as online from dawbot.tokens
    where user_id = ${user} and kind = 'computer' order by seen desc`;

  // Ends a job once. Only the call that ended it gives the use back.
  async function failJob(id, error) {
    const [job] = await sql`update dawbot.jobs set status = 'failed', error = ${error}, at = now()
      where id = ${id} and status in ('waiting', 'working') returning user_id, kind, day`;
    if (job) await uncount([job.user_id, 'everyone'], job.kind, job.day);
  }
  // Work that was cut off mid-way (the function was stopped, or the computer went to sleep) must not hang the phone.
  async function failLost(user) {
    const lost = await sql`select id, status, kind from dawbot.jobs where user_id = ${user} and (
      (status = 'waiting' and at < now() - interval '2 minutes') or
      (status = 'working' and at < now() - (case kind when 'youtube' then interval '6 minutes' else interval '170 seconds' end)))`;
    for (const j of lost) await failJob(j.id, j.kind === 'youtube' ? 'Your computer did not finish this. Check that DAWbot Sync is running there and try again.' : 'That took too long. Try again.');
  }
  async function forgetOldJobs() {
    const old = await sql`delete from dawbot.jobs where id in (select id from dawbot.jobs where at < now() - interval '1 hour' limit 200) returning audio`;
    await storage.remove(old.map((j) => j.audio).filter((a) => a?.startsWith('jobs/')));
  }

  async function startJob(user, kind, input) {
    if (kind !== 'youtube' && !Object.hasOwn(providers.makers, kind)) throw fail('Unknown job', 400);
    if (kind !== 'youtube' && !features[kind]) throw fail('This is not set up yet.', 503);

    // The same words are only ever generated once: lesson narration is shared by everyone.
    let speech = null;
    if (kind === 'speech') {
      speech = sha(`${env.ELEVENLABS_VOICE_ID ?? ''}|${text(input.text, 'text', 700)}`);
      if ((await sql`select 1 from dawbot.speech where hash = ${speech}`).length) {
        const [job] = await sql`insert into dawbot.jobs (user_id, kind, status, info, audio, type) values (${user}, 'speech', 'done', '{}', ${`speech/${speech}.mp3`}, 'mp3') returning id`;
        return job.id;
      }
    }
    let wanted = null;
    if (kind === 'youtube') {
      wanted = youtubeInput(input);
      if (!(await computersOf(user)).some((c) => c.online)) throw fail('Start DAWbot Sync on your computer first. It fetches the audio for you.', 503);
    }
    await failLost(user);
    if ((await sql`select 1 from dawbot.jobs where user_id = ${user} and status in ('waiting', 'working')`).length >= 3) throw fail('Three things are already being made. Wait for one to finish.', 429);
    await take(user, kind);
    const [{ id }] = await sql`insert into dawbot.jobs (user_id, kind, status, input) values (${user}, ${kind}, ${wanted ? 'waiting' : 'working'}, ${wanted ? sql.json(wanted) : null}) returning id`;
    if (!wanted) background(work(id, kind, input, speech));
    background(forgetOldJobs().catch((e) => console.error('[tidy]', e.message)));
    return id;
  }
  async function work(id, kind, input, speech) {
    try {
      const { audio, type = null, info } = await providers.makers[kind](input);
      let path = null;
      if (audio) {
        path = speech ? `speech/${speech}.mp3` : `jobs/${id}.${type}`;
        await storage.put(path, audio, TYPES[type]);
        if (speech) await sql`insert into dawbot.speech values (${speech}) on conflict do nothing`;
      }
      await sql`update dawbot.jobs set status = 'done', info = ${sql.json(info)}, audio = ${path}, type = ${type}, at = now() where id = ${id} and status = 'working'`;
    } catch (e) {
      // The coach marks its own messages with a status; anything else is a bug and stays in the log.
      if (!e.status) console.error(`[job ${kind}]`, e);
      await failJob(id, e.status ? e.message : 'Something went wrong. Try again.').catch((x) => console.error('[job]', x.message));
    }
  }

  // Right code: the email joins this account, or this phone moves to the account that already has it.
  async function finishSignIn(user, email, code) {
    const [row] = await sql`update dawbot.codes set tries = tries + 1 where user_id = ${user} and email = ${email} and expires > now() and tries < 5 returning hash`;
    if (!row || !timingSafeEqual(Buffer.from(row.hash), Buffer.from(sha(`${user}:${email}:${code}`)))) return null;
    await sql`delete from dawbot.codes where user_id = ${user}`;
    const [owner] = await sql`select id from dawbot.users where email = ${email}`;
    if (!owner) await sql`update dawbot.users set email = ${email} where id = ${user}`;
    // Changing to a new address keeps the account, so its backup and computers follow.
    return { id: owner?.id ?? user, token: await newToken(owner?.id ?? user) };
  }

  async function route(req, at, url) {
    const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const [user] = token ? await sql`select u.id, u.email, t.id as device, t.kind, t.hash from dawbot.tokens t join dawbot.users u on u.id = t.user_id where t.hash = ${sha(token)}` : [];

    if (at === 'GET /v1/status') {
      const computers = user ? await computersOf(user.id) : [];
      return json(200, { features: { ...features, youtube: computers.length > 0 } });
    }
    if (at === 'POST /v1/account') {
      await perAddress(req, 'new', newPerAddress, 'Too many new phones from this network today.');
      const [{ id }] = await sql`insert into dawbot.users default values returning id`;
      return json(201, { token: await newToken(id) });
    }
    if (at === 'POST /v1/link/claim') {
      await perAddress(req, 'claim', 30, 'Too many tries from this network today.');
      const body = await readJson(req);
      const code = text(body.code, 'code', 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
      const [link] = await sql`delete from dawbot.links where hash = ${sha(code)} and expires > now() returning user_id`;
      if (!link) throw fail('That code is wrong or has expired. Get a new one in the DAWbot app.', 400);
      return json(201, { token: await newToken(link.user_id, 'computer', text(body.name, 'name', 80, false) || 'Computer') });
    }
    if (!user) throw fail('Please sign in again.', 401);
    const isComputer = user.kind === 'computer';
    if (isComputer && !COMPUTER_MAY.test(at)) throw fail('Not found', 404);

    switch (at) {
      case 'GET /v1/account':
        return json(200, { email: user.email, computers: await computersOf(user.id) });
      case 'DELETE /v1/account':
        await deleteUser(user.id);
        return json(200, { ok: true });
      case 'POST /v1/account/signout':
        await sql`delete from dawbot.tokens where hash = ${user.hash}`;
        return json(200, { ok: true });
      case 'POST /v1/account/email': {
        if (!features.email) throw fail('Email sign-in is not set up yet.', 503);
        const email = text((await readJson(req)).email, 'email', 254).toLowerCase();
        if (!EMAIL.test(email)) throw fail('That email looks incomplete.', 400);
        // Counted per address too, so nobody's inbox can be flooded from many phones.
        if (!await count(`mail:${sha(email)}`, 'email', limit('email'))) throw fail('Too many codes were sent to that address today.', 429);
        await take(user.id, 'email');
        const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
        await sql`insert into dawbot.codes (user_id, email, hash, expires) values (${user.id}, ${email}, ${sha(`${user.id}:${email}:${code}`)}, now() + interval '10 minutes')
          on conflict (user_id, email) do update set hash = excluded.hash, expires = excluded.expires, tries = 0`;
        await providers.mailCode(email, code);
        return json(200, { ok: true });
      }
      case 'POST /v1/account/verify': {
        const body = await readJson(req);
        const email = text(body.email, 'email', 254).toLowerCase();
        const signedIn = await finishSignIn(user.id, email, text(body.code, 'code', 12).replace(/\s/g, ''));
        if (!signedIn) throw fail('That code is wrong or has expired.', 400);
        await sql`delete from dawbot.tokens where hash = ${user.hash}`;
        // The throwaway account this phone started with is no longer needed. Its computers move along.
        if (signedIn.id !== user.id && !user.email) {
          await sql`update dawbot.tokens set user_id = ${signedIn.id} where user_id = ${user.id} and kind = 'computer'`;
          await deleteUser(user.id);
        }
        return json(200, { token: signedIn.token, email });
      }
      case 'POST /v1/link': {
        await take(user.id, 'link');
        const code = Array.from({ length: 8 }, () => LINK_LETTERS[randomInt(LINK_LETTERS.length)]).join('');
        await sql`insert into dawbot.links (user_id, hash, expires) values (${user.id}, ${sha(code)}, now() + interval '10 minutes')
          on conflict (user_id) do update set hash = excluded.hash, expires = excluded.expires`;
        return json(200, { code: `${code.slice(0, 4)}-${code.slice(4)}`, minutes: 10 });
      }
      case 'GET /v1/computer': {
        // A linked computer asks this every few seconds: has anything changed, and is there a clip to fetch?
        await sql`update dawbot.tokens set seen = now() where id = ${user.device}`;
        const [state] = await sql`select rev from dawbot.states where user_id = ${user.id}`;
        const [job] = await sql`update dawbot.jobs set status = 'working', at = now()
          where id = (select id from dawbot.jobs where user_id = ${user.id} and status = 'waiting' and at > now() - interval '2 minutes' order by at limit 1 for update skip locked)
          returning id, input`;
        return json(200, { rev: state?.rev ?? 0, job: job ?? null });
      }
      case 'POST /v1/jobs': {
        const body = await readJson(req, 512 * 1024);
        if (typeof body.input !== 'object' || body.input === null) throw fail('Invalid request', 400);
        return json(202, { id: await startJob(user.id, String(body.kind), body.input) });
      }
      case 'GET /v1/samples': {
        const words = text(url.searchParams.get('q') ?? '', 'search', 100);
        const page = Math.min(5, Math.max(1, parseInt(url.searchParams.get('page') ?? '1', 10) || 1));
        await take(user.id, 'search');
        return json(200, await providers.search(words, page));
      }
      case 'GET /v1/state': {
        const [row] = await sql`select rev, state from dawbot.states where user_id = ${user.id}`;
        return json(200, row ? { rev: row.rev, state: row.state } : { rev: 0, state: null });
      }
      case 'PUT /v1/state': {
        const { rev, state } = await readJson(req, 4 * MB);
        if (!Number.isInteger(rev) || rev < 0 || typeof state !== 'object' || state === null) throw fail('Invalid request', 400);
        // Saves only over the revision the phone last saw, so two phones can't overwrite each other.
        const done = rev === 0
          ? await sql`insert into dawbot.states (user_id, rev, state) values (${user.id}, 1, ${sql.json(state)}) on conflict do nothing returning rev`
          : await sql`update dawbot.states set rev = rev + 1, state = ${sql.json(state)} where user_id = ${user.id} and rev = ${rev} returning rev`;
        return done.length ? json(200, { rev: done[0].rev }) : json(409, { error: { message: 'Changed on another phone.' } });
      }
      case 'GET /v1/files':
        return json(200, { names: (await sql`select name from dawbot.files where user_id = ${user.id}`).map((f) => f.name) });
    }

    const [, method, id, part] = /^(\w+) \/v1\/jobs\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(\/audio|\/result)?$/.exec(at) ?? [];
    if (id && method === 'GET' && part !== '/result') {
      await failLost(user.id);
      const [j] = await sql`select status, error, info, audio, type from dawbot.jobs where id = ${id} and user_id = ${user.id}`;
      if (!j) throw fail('That is no longer available. Make it again.', 404);
      if (!part) return json(200, { status: j.status === 'waiting' ? 'working' : j.status, error: j.error ?? undefined, info: j.info ?? undefined, type: j.type ?? undefined });
      const data = j.status === 'done' && j.audio && await storage.get(j.audio);
      if (!data) throw fail('Not ready yet.', 404);
      return new Response(data, { headers: { 'content-type': TYPES[j.type] } });
    }
    if (id && isComputer) {
      const path = `jobs/${id}.wav`;
      const open = () => sql`select 1 from dawbot.jobs where id = ${id} and user_id = ${user.id} and kind = 'youtube' and status = 'working'`;
      if (!(await open()).length) throw fail('That is no longer needed.', 404);
      if (method === 'PUT' && part === '/audio') {
        await storage.put(path, await readBody(req, FILE_MAX), TYPES.wav);
        // Recorded now, so it is tidied away even if the result never comes.
        await sql`update dawbot.jobs set audio = ${path}, type = 'wav' where id = ${id}`;
        return json(200, { ok: true });
      }
      if (method === 'POST' && part === '/result') {
        const body = await readJson(req);
        if (body.error !== undefined) await failJob(id, text(body.error, 'error', 300));
        else {
          const info = { seconds: Number(body.seconds) || 0, title: text(body.title, 'title', 120), credit: text(body.credit, 'credit', 300) };
          await sql`update dawbot.jobs set status = 'done', info = ${sql.json(info)}, at = now() where id = ${id} and status = 'working' and audio is not null`;
        }
        return json(200, { ok: true });
      }
    }

    const computer = /^DELETE \/v1\/computers\/([0-9a-f-]{36})$/.exec(at);
    if (computer) {
      await sql`delete from dawbot.tokens where id::text = ${computer[1]} and user_id = ${user.id} and kind = 'computer'`;
      return json(200, { ok: true });
    }

    const [, verb, name] = /^(\w+) \/v1\/files\/([^/]+)$/.exec(at) ?? [];
    if (name && FILE_NAME.test(name)) {
      const path = `files/${user.id}/${name}`;
      const type = TYPES[name.split('.').pop()];
      if (verb === 'GET') {
        const [known] = await sql`select 1 from dawbot.files where user_id = ${user.id} and name = ${name}`;
        const data = known && await storage.get(path);
        if (!data) throw fail('That file is not in your backup.', 404);
        return new Response(data, { headers: { 'content-type': type } });
      }
      if (verb === 'DELETE') {
        await storage.remove([path]);
        await sql`delete from dawbot.files where user_id = ${user.id} and name = ${name}`;
        return json(200, { ok: true });
      }
      if (verb === 'PUT') {
        if (!user.email && !(await computersOf(user.id)).length) throw fail('Sign in or link a computer to back up.', 403);
        const data = await readBody(req, FILE_MAX);
        const [{ total }] = await sql`select coalesce(sum(size), 0)::float8 as total from dawbot.files where user_id = ${user.id} and name <> ${name}`;
        if (total + data.length > userFilesMax) throw fail('Your backup is full.', 413);
        await storage.put(path, data, type);
        await sql`insert into dawbot.files (user_id, name, size) values (${user.id}, ${name}, ${data.length}) on conflict (user_id, name) do update set size = excluded.size`;
        return json(200, { ok: true });
      }
    }
    throw fail('Not found', 404);
  }

  return async function handle(req) {
    // Requests carry a token, never cookies, so any web origin may call this.
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    let res;
    try {
      // Supabase puts the function's name in front of the path.
      res = await route(req, `${req.method} ${url.pathname.replace(/^.*?(?=\/v1\/)/, '')}`, url);
    } catch (e) {
      if (!e.safe) console.error('[app]', e);
      res = json(e.safe ? e.status : 500, { error: { message: e.safe ? e.message : 'Something went wrong. Try again.' } });
    }
    for (const [k, v] of Object.entries(CORS)) res.headers.set(k, v);
    res.headers.set('cache-control', 'no-store');
    return res;
  };
}
