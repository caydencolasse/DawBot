// node --test desktop/sync.test.mjs  (needs ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSplitter, doJob, fetchClip, mirror, safe, splitFile } from './sync.mjs';

const WAV = new Uint8Array([82, 73, 70, 70, 1, 2, 3]);
const chords = { type: 'chords', root: 9, mode: 'minor', bpm: 90, sound: 'piano', slots: [0, 5, 2, 6] };
const project = (o) => ({ id: 'p1', name: 'Night / Drive', daw: 'Ableton Live', bpm: 90, key: 'A minor', status: 'synced', sections: [{ name: 'Verse', sketched: false }], ...o });
const base = () => ({
  name: 'Sam', onboarded: true, daw: 'ableton', level: 'new', topics: [], dailyMinutes: 10, streak: 0, bestStreak: 0, lastActiveDay: null, xp: 0, minutesToday: 0, completed: [], changedAt: 1, deleted: {},
  projects: [project()],
  ideas: [
    { id: 'idea-chords', kind: 'chords', title: 'Moody', meta: '', projectId: 'p1', section: 'Verse', data: chords },
    { id: 'idea-rain', kind: 'clip', title: 'Rain', meta: '', projectId: 'p1', data: { type: 'clip', source: 'library', file: 'idea-rain.wav', seconds: 2, credit: 'Rain by Ann' } },
    { id: 'idea-note', kind: 'note', title: 'Words', meta: '', projectId: null, data: { type: 'note', text: 'Call it Dusk' } },
  ],
});
function world(state = base()) {
  const root = mkdtempSync(join(tmpdir(), 'dawbot-test-'));
  const w = {
    root, state, memory: {}, version: 3, names: ['idea-rain.wav'], pulled: 0,
    at: (...p) => join(root, ...p),
    index: (f) => JSON.parse(readFileSync(join(root, f, 'project.json'), 'utf8')),
    client: { json: async (_, path) => (path === '/v1/state' ? { rev: 1, state: { v: w.version, state: structuredClone(w.state) } } : { names: w.names }), bytes: async () => { w.pulled++; return WAV; } },
    sync: () => mirror({ client: w.client, root, memory: w.memory }),
  };
  return w;
}

test('writes a folder per project with MIDI, samples and a file for the plugin', async () => {
  const w = world();
  await w.sync();
  assert.deepEqual(readdirSync(w.root).sort(), ['Loose ideas', 'Night Drive']);
  assert.equal(readFileSync(w.at('Night Drive', 'MIDI', 'Moody.mid')).subarray(0, 4).toString(), 'MThd');
  assert.deepEqual(new Uint8Array(readFileSync(w.at('Night Drive', 'Samples', 'Rain.wav'))), WAV);
  const p = w.index('Night Drive');
  assert.deepEqual([p.id, p.name, p.bpm, p.key, p.daw], ['p1', 'Night / Drive', 90, 'A minor', 'Ableton Live']);
  assert.deepEqual(p.ideas.map((i) => [i.title, i.section, i.files]), [['Moody', 'Verse', [{ role: 'midi', path: 'MIDI/Moody.mid' }]], ['Rain', null, [{ role: 'audio', path: 'Samples/Rain.wav' }]]]);
  assert.deepEqual(p.sections, [{ name: 'Verse', sketched: true }]);
  assert.equal(p.ideas[1].credit, 'Rain by Ann');
  assert.equal(w.index('Loose ideas').ideas[0].text, 'Call it Dusk');
  assert.ok(!readdirSync(w.at('Night Drive'), { recursive: true }).some((f) => String(f).endsWith('.part')));
});

test('a second run changes nothing and downloads nothing', async () => {
  const w = world();
  await w.sync();
  const before = JSON.stringify(w.memory);
  await w.sync();
  assert.equal(w.pulled, 1);
  assert.equal(JSON.stringify(w.memory), before);
});

test('renaming or deleting on the phone never moves a file a DAW may be using', async () => {
  const w = world();
  await w.sync();
  w.state.projects[0].name = 'Dawn';
  w.state.ideas = [{ ...w.state.ideas[0], title: 'Bright' }];
  await w.sync();
  assert.ok(existsSync(w.at('Night Drive', 'Samples', 'Rain.wav')));
  const p = w.index('Night Drive');
  assert.equal(p.name, 'Dawn');
  assert.deepEqual(p.ideas.map((i) => [i.title, i.files[0].path]), [['Bright', 'MIDI/Moody.mid']]);
  assert.ok(existsSync(w.at('Night Drive', 'MIDI', 'Moody.mid')));
});

test('changed chords update the MIDI, but a file edited on the computer is kept', async () => {
  const w = world();
  await w.sync();
  const at = w.at('Night Drive', 'MIDI', 'Moody.mid');
  const first = readFileSync(at);
  w.state.ideas[0].data = { ...chords, slots: [0, 3, 4, 0] };
  await w.sync();
  assert.notDeepEqual(readFileSync(at), first);
  writeFileSync(at, 'mine');
  w.state.ideas[0].data = { ...chords, slots: [0, 1, 2, 3] };
  await w.sync();
  assert.equal(readFileSync(at, 'utf8'), 'mine');
  assert.equal(w.index('Night Drive').ideas[0].files[0].path, 'MIDI/Moody 2.mid');
});

test('names cannot leave the folder, and a folder that is already there is left alone', async () => {
  assert.equal(safe('../../etc'), 'etc');
  assert.equal(safe('..'), 'DAWbot');
  assert.equal(safe('CON'), 'DAWbot CON');
  const w = world({ ...base(), projects: [project({ name: '..\\..' }), project({ id: 'p2', name: 'Night / Drive' })] });
  await w.sync();
  assert.deepEqual(readdirSync(w.root).sort(), ['DAWbot', 'Loose ideas', 'Night Drive']);
  const v = world();
  (await import('node:fs')).mkdirSync(v.at('Night Drive'));
  await v.sync();
  assert.ok(existsSync(v.at('Night Drive 2', 'project.json')));
});

test('waits for a sound that is not backed up yet, and stops for a newer app', async () => {
  const w = world();
  w.names = [];
  await w.sync();
  assert.deepEqual(w.index('Night Drive').ideas[1].files, []);
  w.names = ['idea-rain.wav'];
  await w.sync();
  assert.equal(w.index('Night Drive').ideas[1].files.length, 1);
  w.version = 99;
  await assert.rejects(w.sync(), /Update DAWbot Sync/);
});

// Stands in for yt-dlp: a tone where the real one would download.
function tool(body) {
  const file = join(mkdtempSync(join(tmpdir(), 'dawbot-tool-')), 'yt-dlp');
  writeFileSync(file, `#!${process.execPath}\nconst a = process.argv.slice(2);\n${body}`);
  chmodSync(file, 0o755);
  return file;
}
const ffmpeg = spawnSync('which', ['ffmpeg']).stdout.toString().trim();

test('fetches and cuts a clip with the tools on this computer', async () => {
  const ytdlp = tool(`require('node:child_process').execFileSync('${ffmpeg}', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=duration=9', a[a.indexOf('-o') + 1].replace('%(ext)s', 'wav')]);
if (a.at(-1) !== 'https://www.youtube.com/watch?v=abcdefghijk' || a.at(-2) !== '--') process.exit(1);
console.log(JSON.stringify({ title: 'Loop', uploader: 'Ann', duration: 9 }));`);
  const clip = await fetchClip({ id: 'abcdefghijk', start: 2, seconds: 3 }, { ytdlp, ffmpeg });
  assert.equal(clip.seconds, 3);
  assert.deepEqual([clip.title, clip.credit], ['Loop', 'Ann · https://youtu.be/abcdefghijk']);
  await assert.rejects(fetchClip({ id: 'abcdefghijk', start: 20, seconds: 3 }, { ytdlp, ffmpeg }), /after the end/);
  await assert.rejects(fetchClip({ id: '--exec=rm123', start: 0, seconds: 3 }, { ytdlp, ffmpeg }), /could not be read/);
  await assert.rejects(fetchClip({ id: 'abcdefghijk', start: 0, seconds: 3 }, { ytdlp: null, ffmpeg }), /yt-dlp and ffmpeg/);
});

test('hands in the clip, or tells the phone in plain words what went wrong', async () => {
  const sent = [];
  const client = { json: async (method, path, body) => { sent.push([method, path, body]); return {}; } };
  await doJob(client, { id: 'j1', input: {} }, async () => ({ audio: WAV, seconds: 1, title: 'T', credit: 'C' }));
  assert.deepEqual(sent, [['PUT', '/v1/jobs/j1/audio', WAV], ['POST', '/v1/jobs/j1/result', { seconds: 1, title: 'T', credit: 'C' }]]);
  sent.length = 0;
  await assert.rejects(doJob(client, { id: 'j1', input: {} }, async () => { throw new Error('/Users/sam/secret path'); }));
  assert.deepEqual(sent[0][2], { error: 'Your computer could not fetch that audio. Try again.' });
});

test('a sample is split once, beside the syncing, and a deleted part stays deleted', async () => {
  const w = world();
  w.state.ideas[1].data.parts = true;
  let runs = 0;
  let ready;
  const finished = new Promise((r) => { ready = r; });
  const split = createSplitter({ available: () => true, ready, work: async (path) => { runs++; assert.ok(existsSync(path)); return { drums: WAV, bass: WAV, vocals: WAV, other: WAV }; } });
  const go = () => mirror({ client: w.client, root: w.root, memory: w.memory, split });
  await go();
  assert.deepEqual(w.index('Night Drive').ideas[1].files.map((f) => f.role), ['audio']);
  await finished;
  await go();
  assert.deepEqual(w.index('Night Drive').ideas[1].files.map((f) => f.role), ['audio', 'drums', 'bass', 'vocals', 'other']);
  assert.ok(existsSync(w.at('Night Drive', 'Samples', 'Rain (drums).wav')));
  rmSync(w.at('Night Drive', 'Samples', 'Rain (bass).wav'));
  await go();
  assert.deepEqual(w.index('Night Drive').ideas[1].files.map((f) => f.role), ['audio', 'drums', 'vocals', 'other']);
  assert.equal(runs, 1);
});

test('a failed split is said once and not repeated', async () => {
  const said = [];
  const split = createSplitter({ available: () => true, log: (t) => said.push(t), work: async () => { throw new Error('no memory'); } });
  assert.equal(await split('k', '/x/Rain.wav'), null);
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(await split('k', '/x/Rain.wav'), null);
  assert.deepEqual(said, ['Splitting Rain.wav into parts', "Couldn't split Rain.wav. no memory"]);
});

test('splitting reads what the tool writes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'dawbot-test-'));
  const tool = join(dir, 'demucs');
  writeFileSync(tool, `#!/usr/bin/env node
const fs = require('fs'), a = process.argv.slice(2), out = a[a.indexOf('-o') + 1] + '/' + a[a.indexOf('-n') + 1];
fs.mkdirSync(out, { recursive: true });
for (const stem of ['drums', 'bass', 'other', 'vocals']) fs.writeFileSync(out + '/' + a[a.indexOf('--filename') + 1].replace('{stem}', stem).replace('{ext}', 'wav'), stem);`, { mode: 0o755 });
  const made = await splitFile('/x/Rain.wav', { demucs: tool });
  assert.equal(Buffer.from(made.bass).toString(), 'bass');
});
