// Recordings, samples and generated audio, kept as files next to the app's saved data (web: files.web.ts).
import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

const folder = () => {
  const d = new Directory(Paths.document, 'audio');
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
};
const file = (name: string) => new File(folder(), name);

export async function saveFile(name: string, bytes: Uint8Array): Promise<void> {
  const f = file(name);
  if (!f.exists) f.create();
  f.write(bytes);
}

export async function readFile(name: string): Promise<Uint8Array | null> {
  const f = file(name);
  return f.exists ? f.bytes() : null;
}

export async function hasFile(name: string): Promise<boolean> {
  return file(name).exists;
}

export async function deleteFile(name: string): Promise<void> {
  const f = file(name);
  if (f.exists) f.delete();
}

export async function clearFiles(): Promise<void> {
  const d = folder();
  if (d.exists) d.delete();
}

// Something the audio player can open, or null if the file isn't on this phone.
export async function playable(name: string): Promise<string | null> {
  const f = file(name);
  return f.exists ? f.uri : null;
}

// Moves a finished recording into the app's own files and returns its name.
export async function keepRecording(uri: string, id: string): Promise<string> {
  const name = `${id}.m4a`;
  const to = file(name);
  if (to.exists) to.delete();
  await new File(uri).move(to);
  return name;
}

// A short-lived file, for playing audio that was just rendered.
let count = 0;
export async function tempFile(bytes: Uint8Array, ext: string): Promise<{ uri: string; release: () => void }> {
  const f = new File(Paths.cache, `play-${++count}.${ext}`);
  if (f.exists) f.delete();
  f.create();
  f.write(bytes);
  return {
    uri: f.uri,
    release: () => {
      try {
        if (f.exists) f.delete();
      } catch {
        // The system clears this folder on its own.
      }
    },
  };
}

const UTI: Record<string, string> = { 'audio/midi': 'public.midi-audio', 'audio/wav': 'com.microsoft.waveform-audio', 'audio/mpeg': 'public.mp3', 'audio/mp4': 'public.mpeg-4-audio', 'application/zip': 'public.zip-archive' };

// Opens the phone's share sheet: Files, AirDrop, Messages, or straight into a music app.
export async function share(name: string, bytes: Uint8Array, mime: string): Promise<void> {
  if (!(await isAvailableAsync())) throw new Error("Sharing isn't available on this device.");
  const dir = new Directory(Paths.cache, 'share');
  if (dir.exists) dir.delete(); // the previous share is done by now
  dir.create({ intermediates: true });
  const f = new File(dir, name);
  f.create();
  f.write(bytes);
  await shareAsync(f.uri, { mimeType: mime, UTI: UTI[mime], dialogTitle: name });
}
