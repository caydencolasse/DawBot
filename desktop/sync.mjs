#!/usr/bin/env node
// DAWbot Sync: keeps a folder on this computer for each project made on the phone, and fetches audio the phone asks for.
//   node desktop/sync.mjs            link with a code from the app (first time), then keep running
//   node desktop/sync.mjs --unlink   forget this computer
// Files already in a project folder are never moved or deleted, because a DAW session may be using them.
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir, hostname, tmpdir } from 'node:os';
import { basename, delimiter, dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { pathToFileURL } from 'node:url';
import { restoreState, SAVE_VERSION } from '../mobile/src/data/persist.ts';
import { ideaFile } from '../mobile/src/data/sync.ts';
import { songToMidi } from '../mobile/src/music/midi.ts';
import { ideaSong } from '../mobile/src/music/song.ts';

const API = process.env.DAWBOT_API_URL ?? 'https://yxjuryrzqwvfzqiogkum.supabase.co/functions/v1/dawbot';
const EMPTY = { name: '', onboarded: false, daw: 'unsure', level: 'new', topics: [], dailyMinutes: 10, streak: 0, bestStreak: 0, lastActiveDay: null, xp: 0, minutesToday: 0, completed: [], ideas: [], projects: [], changedAt: 0, deleted: {} };
const LOOSE = { id: 'loose', name: 'Loose ideas', daw: '', bpm: 0, key: '', sections: [] };

const PARTS = ['drums', 'bass', 'vocals', 'other'];

const sha = (data) => createHash('sha256').update(data).digest('hex');
// A name every operating system accepts, that can't point outside its folder.
export const safe = (s) => {
  const name = String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/^[. ]+|[. ]+$/g, '');
  return !name || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name) ? `DAWbot ${name}`.trim() : name;
};
const read = (path) => readFile(path).catch((e) => { if (e.code === 'ENOENT') return null; throw e; });
// Through a second file, so the DAW or plugin never sees half of one.
async function put(path, data, mode) {
  await mkdir(dirname(path), { recursive: true });
  const part = `${path}.${randomUUID().slice(0, 8)}.part`;
  await writeFile(part, data, { mode });
  await rename(part, path);
}

export function createClient({ api = API, token = null, fetchImpl = fetch } = {}) {
  const call = async (method, path, body, timeout = 30_000) => {
    const bytes = body instanceof Uint8Array;
    const res = await fetchImpl(api + path, {
      method,
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': bytes ? 'audio/wav' : 'application/json' }) },
      body: body && (bytes ? body : JSON.stringify(body)),
      signal: AbortSignal.timeout(timeout),
    });
    if (res.ok) return res;
    const message = (await res.json().catch(() => null))?.error?.message ?? `DAWbot answered ${res.status}.`;
    throw Object.assign(new Error(message), { status: res.status });
  };
  return { json: async (...a) => (await call(...a)).json(), bytes: async (path) => new Uint8Array(await (await call('GET', path, undefined, 120_000)).arrayBuffer()) };
}

// Writes everything in `state` into `root`. `memory` remembers which file belongs to which idea.
// `split` hands over a sample's parts once they are ready, and null until then.
export async function mirror({ client, root, memory, save = async () => {}, log = () => {}, split = async () => null }) {
  const { state: raw } = await client.json('GET', '/v1/state');
  if (!raw) return;
  if (raw.v > SAVE_VERSION) throw new Error('Your phone has a newer DAWbot. Update DAWbot Sync.');
  if (raw.v !== SAVE_VERSION) return; // the phone saves again in the current form when it is next opened
  const { state } = restoreState(raw.state, EMPTY);
  memory.folders ??= {};
  memory.files ??= {};
  const backedUp = new Set((await client.json('GET', '/v1/files')).names);
  const loose = state.ideas.filter((i) => !state.projects.some((p) => p.id === i.projectId));

  for (const project of loose.length ? [...state.projects, LOOSE] : state.projects) {
    if (!memory.folders[project.id]) {
      const taken = new Set(Object.values(memory.folders).map((f) => f.toLowerCase()));
      let name = safe(project.name);
      for (let n = 2; taken.has(name.toLowerCase()) || existsSync(join(root, name)); n++) name = `${safe(project.name)} ${n}`;
      memory.folders[project.id] = name;
      await save();
    }
    const folder = memory.folders[project.id];
    const items = [];
    for (const idea of project === LOOSE ? loose : state.ideas.filter((i) => i.projectId === project.id)) {
      const files = [];
      const put1 = async (role, sub, ext, version, make) => {
        const path = await place(`${idea.id}/${role}`, folder, sub, safe(idea.title), ext, version, make);
        if (path) files.push({ role, path });
      };
      const song = idea.data && ideaSong(idea.data);
      if (song) {
        const midi = songToMidi(song, idea.title);
        await put1('midi', 'MIDI', 'mid', sha(midi), async () => midi);
      }
      const audio = ideaFile(idea);
      if (audio && backedUp.has(audio)) {
        await put1('audio', idea.data.type === 'hum' ? 'Recordings' : 'Samples', audio.split('.').pop(), audio, () => client.bytes(`/v1/files/${audio}`));
        if (idea.data.parts) files.push(...await parts(idea, folder, audio, files.at(-1).path));
      }
      items.push({ id: idea.id, kind: idea.kind, title: idea.title, section: idea.section ?? null, files, ...(idea.data?.type === 'note' && { text: idea.data.text }), ...(idea.data?.credit && { credit: idea.data.credit }), ...(idea.data?.bpm && { bpm: idea.data.bpm }) });
    }
    // What the plugin reads. Paths are relative to this file.
    const { id, name, daw, bpm, key } = project;
    // As in the app, a section with an idea in it counts as sketched.
    const sections = project.sections.map((s) => ({ ...s, sketched: s.sketched || items.some((i) => i.section === s.name) }));
    const index = `${JSON.stringify({ format: 1, id, name, daw, bpm, key, sections, ideas: items }, null, 2)}\n`;
    const at = join(root, folder, 'project.json');
    if (String(await read(at)) !== index) await put(at, index);
  }

  async function parts(idea, folder, version, source) {
    const known = PARTS.map((role) => memory.files[`${idea.id}/${role}`]);
    // Split once. A part the person deleted here stays deleted.
    if (known.every((k) => k?.folder === folder && k.version === version)) return PARTS.flatMap((role, i) => (existsSync(join(root, folder, known[i].path)) ? [{ role, path: known[i].path }] : []));
    const made = await split(`${folder}/${version}`, join(root, folder, source));
    if (!made) return [];
    const files = [];
    for (const role of PARTS) files.push({ role, path: await place(`${idea.id}/${role}`, folder, 'Samples', `${safe(idea.title)} (${role})`, 'wav', version, async () => made[role]) });
    return files;
  }

  async function place(id, folder, sub, title, ext, version, make) {
    const known = memory.files[id];
    const current = known?.folder === folder ? await read(join(root, folder, known.path)) : null;
    if (current && known.version === version) return known.path;
    const data = await make();
    let path = current && sha(current) === known.hash ? known.path : null; // changed on this computer: that one is kept
    for (let n = 1; !path; n++) {
      const tryPath = `${sub}/${title}${n > 1 ? ` ${n}` : ''}.${ext}`;
      if (!existsSync(join(root, folder, tryPath))) path = tryPath;
    }
    await put(join(root, folder, path), data);
    memory.files[id] = { folder, path, version, hash: sha(data) };
    await save();
    log(`Saved ${folder}/${path}`);
    return path;
  }
}

function program(name) {
  const exe = process.platform === 'win32' ? `${name}.exe` : name;
  const dirs = [...(process.env.PATH ?? '').split(delimiter), '/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.local', 'bin')];
  return dirs.filter(Boolean).map((d) => join(d, exe)).find((p) => existsSync(p)) ?? null;
}
const run = (file, args, timeout) => new Promise((done, failed) => execFile(file, args, { timeout, killSignal: 'SIGKILL', maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (e, out, err) => (e ? failed(Object.assign(e, { said: String(err) })) : done(String(out)))));
const oops = (message) => Object.assign(new Error(message), { plain: true });

// Fetches one clip with the tools on this computer. The phone asked the person to confirm their right to use it.
export async function fetchClip({ id, start, seconds }, { ytdlp = program('yt-dlp'), ffmpeg = program('ffmpeg') } = {}) {
  if (!/^[\w-]{11}$/.test(id) || !(start >= 0 && start <= 3600) || !(seconds >= 1 && seconds <= 120)) throw oops('That clip could not be read.');
  if (!ytdlp || !ffmpeg) throw oops('Your computer needs two free tools for this: yt-dlp and ffmpeg. DAWbot Sync shows how to add them.');
  const dir = await mkdtemp(join(tmpdir(), 'dawbot-'));
  try {
    let said;
    try {
      said = await run(ytdlp, ['--no-config', '--no-playlist', '--no-progress', '--no-cache-dir', '-f', 'bestaudio/best', '--match-filters', '!is_live & duration<=3600', '--max-filesize', '200M',
        '--js-runtimes', `node:${process.execPath}`, '--ffmpeg-location', ffmpeg, '--socket-timeout', '20', '--retries', '2',
        '--print', 'after_move:%(.{title,uploader,duration})j', '-o', join(dir, 'source.%(ext)s'), '--', `https://www.youtube.com/watch?v=${id}`], 240_000);
    } catch (e) {
      console.error(`  yt-dlp: ${(e.said || e.message).trim().split('\n').pop().slice(0, 300)}`);
      throw oops('YouTube did not give out that audio. Check the link, or update yt-dlp on your computer.');
    }
    const line = said.trim().split('\n').pop();
    if (!line) throw oops('That video is live, over an hour long or too large.');
    const about = JSON.parse(line);
    if (about.duration && start >= about.duration) throw oops('The start is after the end of the video.');
    const source = (await readdir(dir)).find((f) => f.startsWith('source.'));
    const out = join(dir, 'clip.wav');
    await run(ffmpeg, ['-nostdin', '-v', 'error', '-ss', String(start), '-t', String(seconds), '-i', join(dir, source), '-vn', '-ac', '2', '-ar', '44100', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', out], 60_000);
    const audio = new Uint8Array(await readFile(out));
    if (audio.length <= 44) throw oops('There is no sound at that point in the video.');
    return { audio, seconds: (audio.length - 44) / (44_100 * 4), title: String(about.title || 'YouTube clip').slice(0, 120), credit: `${String(about.uploader || 'YouTube').slice(0, 200)} · https://youtu.be/${id}` };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Splits one sample into PARTS with the tool on this computer.
export async function splitFile(path, { demucs = program('demucs') } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'dawbot-'));
  try {
    await run(demucs, ['-n', 'htdemucs', '-o', dir, '--filename', '{stem}.{ext}', '--', path], 30 * 60_000);
    return Object.fromEntries(await Promise.all(PARTS.map(async (p) => [p, new Uint8Array(await readFile(join(dir, 'htdemucs', `${p}.wav`)))])));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Splitting takes minutes, so it happens beside the syncing, one sample at a time.
export function createSplitter({ log = () => {}, ready = () => {}, work = splitFile, available = () => !!program('demucs') } = {}) {
  const jobs = new Map(); // key to null while it runs, then the parts
  const failed = new Set();
  let queue = Promise.resolve();
  let told = false;
  return async (key, path) => {
    if (jobs.get(key)) {
      const made = jobs.get(key);
      jobs.delete(key);
      return made;
    }
    if (jobs.has(key) || failed.has(key)) return null;
    if (!available()) {
      if (!told) log('To split samples into parts, install uv from https://docs.astral.sh/uv, run "uv tool install demucs", and open DAWbot Sync again.');
      told = true;
      return null;
    }
    jobs.set(key, null);
    queue = queue.then(async () => {
      log(`Splitting ${basename(path)} into parts`);
      try {
        jobs.set(key, await work(path));
        ready();
      } catch (e) {
        jobs.delete(key);
        failed.add(key); // tried again the next time DAWbot Sync opens
        log(`Couldn't split ${basename(path)}. ${String(e.said || e.message).trim().split('\n').pop().slice(0, 200)}`);
      }
    });
    return null;
  };
}

export async function doJob(client, job, fetcher = fetchClip) {
  try {
    const { audio, ...result } = await fetcher(job.input);
    await client.json('PUT', `/v1/jobs/${job.id}/audio`, audio, 180_000);
    await client.json('POST', `/v1/jobs/${job.id}/result`, result);
    return result.title;
  } catch (e) {
    await client.json('POST', `/v1/jobs/${job.id}/result`, { error: e.plain ? e.message : 'Your computer could not fetch that audio. Try again.' }).catch(() => {});
    throw e;
  }
}

async function main() {
  const root = resolve(process.env.DAWBOT_FOLDER ?? join(homedir(), 'Music', 'DAWbot'));
  const where = resolve(process.env.DAWBOT_SYNC_FILE ?? join(homedir(), '.dawbot', 'sync.json'));
  const kept = JSON.parse((await read(where)) ?? '{}');
  const save = () => put(where, JSON.stringify(kept), 0o600); // holds this computer's key
  const say = (text) => console.log(`${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}  ${text}`);

  if (process.argv.includes('--unlink')) {
    if (kept.token) await createClient({ token: kept.token }).json('POST', '/v1/account/signout').catch((e) => { if (e.status !== 401) throw e; });
    delete kept.token;
    await save();
    return console.log('This computer is no longer linked. Your project folders are still here.');
  }
  const link = async () => {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    console.log('\nIn the DAWbot app, open Settings, Your computer, and tap Get a code.\n');
    while (!kept.token) {
      const code = (await ask.question('Type the code here: ')).trim();
      if (!code) continue;
      try {
        kept.token = (await createClient().json('POST', '/v1/link/claim', { code, name: hostname().replace(/\.local$/, '').slice(0, 80) })).token;
      } catch (e) { console.log(e.status ? e.message : "Can't reach DAWbot. Check your connection."); }
    }
    ask.close();
    await save();
    console.log('\nLinked.');
  };

  console.log('DAWbot Sync');
  if (!kept.token) await link();
  await mkdir(root, { recursive: true });
  console.log(`Your projects are in ${root}\nKeep this window open. Press Ctrl+C to stop.`);
  if (!program('yt-dlp') || !program('ffmpeg')) console.log(`To fetch audio from YouTube, also install yt-dlp and ffmpeg${process.platform === 'darwin' ? ': brew install yt-dlp ffmpeg' : ''}.`);
  console.log('');

  let done = null; // the revision already in the folders
  let trouble = '';
  const split = createSplitter({ log: say, ready: () => { done = null; } });
  let jobs = Promise.resolve();
  for (;;) {
    try {
      const client = createClient({ token: kept.token });
      const { rev, job } = await client.json('GET', '/v1/computer');
      if (job) {
        say('Fetching audio for your phone');
        jobs = jobs.then(() => doJob(client, job)).then((t) => say(`Sent "${t}" to your phone`), (e) => say(e.message));
      }
      if (rev !== done) {
        done = rev; // first, so parts that get ready meanwhile start another round
        try { await mirror({ client, root, memory: kept, save, log: say, split }); } catch (e) { done = null; throw e; }
      }
      if (trouble) say('Connected again');
      trouble = '';
    } catch (e) {
      if (e.status === 401) {
        delete kept.token;
        await save();
        console.log('\nThis computer was unlinked.');
        await link();
        done = null;
        continue;
      }
      const message = e.name === 'TypeError' || e.name === 'TimeoutError' ? "Can't reach DAWbot. Trying again." : e.message;
      if (message !== trouble) say(message);
      trouble = message;
    }
    await new Promise((r) => setTimeout(r, 8000));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
