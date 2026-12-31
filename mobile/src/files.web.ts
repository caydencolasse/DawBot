// The same as files.ts for the web build: audio lives in the browser's IndexedDB, and sharing is a download.
const MIME: Record<string, string> = { wav: 'audio/wav', mp3: 'audio/mpeg', m4a: 'audio/mp4', webm: 'audio/webm' };
const typeOf = (name: string) => MIME[name.split('.').pop() ?? ''] ?? 'application/octet-stream';
const blob = (bytes: Uint8Array, type: string) => new Blob([bytes as Uint8Array<ArrayBuffer>], { type });

let opening: Promise<IDBDatabase> | null = null;
const open = () =>
  (opening ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('dawbot-audio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      opening = null;
      reject(r.error);
    };
  }));

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const tx = (await open()).transaction('files', mode);
  const request = work(tx.objectStore('files'));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export async function saveFile(name: string, bytes: Uint8Array): Promise<void> {
  await run('readwrite', (s) => s.put(bytes, name));
}
export async function readFile(name: string): Promise<Uint8Array | null> {
  return ((await run('readonly', (s) => s.get(name))) as Uint8Array | undefined) ?? null;
}
export async function hasFile(name: string): Promise<boolean> {
  return (await run('readonly', (s) => s.count(name))) > 0;
}
const urls = new Map<string, string>();
const forget = (name: string) => {
  const url = urls.get(name);
  if (url) URL.revokeObjectURL(url);
  urls.delete(name);
};
export async function deleteFile(name: string): Promise<void> {
  forget(name);
  await run('readwrite', (s) => s.delete(name));
}
export async function clearFiles(): Promise<void> {
  [...urls.keys()].forEach(forget);
  await run('readwrite', (s) => s.clear());
}

export async function playable(name: string): Promise<string | null> {
  const known = urls.get(name);
  if (known) return known;
  const bytes = await readFile(name);
  if (!bytes) return null;
  const url = URL.createObjectURL(blob(bytes, typeOf(name)));
  urls.set(name, url);
  return url;
}

export async function keepRecording(uri: string, id: string): Promise<string> {
  const recorded = await (await fetch(uri)).blob();
  const name = `${id}.${recorded.type.includes('mp4') ? 'm4a' : 'webm'}`;
  await saveFile(name, new Uint8Array(await recorded.arrayBuffer()));
  return name;
}

export async function tempFile(bytes: Uint8Array, ext: string): Promise<{ uri: string; release: () => void }> {
  const uri = URL.createObjectURL(blob(bytes, typeOf(`x.${ext}`)));
  return { uri, release: () => URL.revokeObjectURL(uri) };
}

export async function share(name: string, bytes: Uint8Array, mime: string): Promise<void> {
  const url = URL.createObjectURL(blob(bytes, mime));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
