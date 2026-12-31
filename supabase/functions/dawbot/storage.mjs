// DAWbot's private storage bucket.
export function createStorage({ url, key, fetchImpl = fetch }) {
  // New secret keys go in apikey alone; the older kind is also a bearer token.
  const auth = key?.startsWith('sb_') ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` };
  const at = (path) => `${url}/storage/v1/object/dawbot/${path}`;
  return {
    async put(path, data, type) {
      const res = await fetchImpl(at(path), { method: 'POST', headers: { ...auth, 'content-type': type, 'x-upsert': 'true' }, body: data });
      if (!res.ok) throw new Error(`storage put HTTP ${res.status} ${(await res.text()).slice(0, 200)}`);
    },
    // The file as a stream, or null when it is not there.
    async get(path) {
      const res = await fetchImpl(at(path), { headers: auth });
      if (res.ok) return res.body;
      await res.body?.cancel();
      if (res.status !== 400 && res.status !== 404) throw new Error(`storage get HTTP ${res.status}`);
      return null;
    },
    async remove(paths) {
      for (let i = 0; i < paths.length; i += 500) {
        const res = await fetchImpl(`${url}/storage/v1/object/dawbot`, {
          method: 'DELETE', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ prefixes: paths.slice(i, i + 500) }),
        });
        if (!res.ok) throw new Error(`storage remove HTTP ${res.status}`);
        await res.body?.cancel();
      }
    },
  };
}
