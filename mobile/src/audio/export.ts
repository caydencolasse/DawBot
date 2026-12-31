// Sends ideas out of the app as files any DAW opens.
import type { Idea, Project } from '../data/persist';
import { ideaFile } from '../data/sync';
import { readFile, share } from '../files';
import { songToMidi } from '../music/midi';
import { ideaSong } from '../music/song';
import { renderSong, toWav } from '../music/synth';
import { zip } from '../music/zip';

const MIME: Record<string, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', webm: 'audio/webm' };
const fileSafe = (s: string) => s.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'DAWbot idea';

export async function shareMidi(idea: Idea) {
  const song = idea.data && ideaSong(idea.data);
  if (!song) throw new Error('There are no notes in this idea yet.');
  await share(`${fileSafe(idea.title)}.mid`, songToMidi(song, idea.title), 'audio/midi');
}

// The recording or sample itself, or the notes played by the app's own instruments.
async function audioOf(idea: Idea): Promise<{ ext: string; bytes: Uint8Array } | null> {
  const name = ideaFile(idea);
  if (name) {
    const bytes = await readFile(name);
    return bytes && { ext: name.split('.').pop()!, bytes };
  }
  const song = idea.data && ideaSong(idea.data);
  return song ? { ext: 'wav', bytes: toWav(await renderSong(song)) } : null;
}

export async function shareAudio(idea: Idea) {
  const audio = await audioOf(idea);
  if (!audio) throw new Error(ideaFile(idea) ? "This sound isn't on your phone yet. Sync to get it." : 'There is nothing to play in this idea yet.');
  await share(`${fileSafe(idea.title)}.${audio.ext}`, audio.bytes, MIME[audio.ext]);
}

// One .zip per project: a folder for each section with its MIDI and audio, and a text file with the plan.
export async function shareProject(project: Project, ideas: Idea[]) {
  const mine = ideas.filter((i) => i.projectId === project.id);
  const files: { name: string; data: Uint8Array }[] = [];
  const used = new Set<string>();
  const add = (folder: string, title: string, ext: string, data: Uint8Array) => {
    let name = `${folder}/${title}.${ext}`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${folder}/${title} ${n}.${ext}`;
    used.add(name.toLowerCase());
    files.push({ name, data });
  };
  const plan = [project.name, [project.daw, `${project.bpm} BPM`, project.key].filter(Boolean).join(', '), '', `Song map: ${project.sections.map((s) => s.name).join(', ')}`, ''];
  for (const idea of mine) {
    const folder = fileSafe(idea.section ?? 'Not placed yet');
    const title = fileSafe(idea.title);
    const song = idea.data && ideaSong(idea.data);
    if (song) add(folder, title, 'mid', songToMidi(song, idea.title));
    const audio = await audioOf(idea);
    if (audio) add(folder, title, audio.ext, audio.bytes);
    plan.push(`${idea.section ?? 'Not placed yet'}: ${idea.title}${idea.meta ? ` (${idea.meta})` : ''}`);
    if (idea.data?.type === 'note') plan.push(idea.data.text);
    if (idea.data?.type === 'clip' && idea.data.credit) plan.push(`  Credit: ${idea.data.credit}`);
  }
  files.unshift({ name: 'Read me.txt', data: new TextEncoder().encode(`${plan.join('\n')}\n`) });
  await share(`${fileSafe(project.name)}.zip`, zip(files), 'application/zip');
}
