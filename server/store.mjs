// Accounts, daily limits and backups in one SQLite file. Needs Node 22.13+ (built-in node:sqlite, no packages).
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const CODE_MINUTES = 10;
const CODE_TRIES = 5;
const sha = (s) => createHash('sha256').update(s).digest('hex');
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

export function openStore(dir, now = Date.now) {
  if (dir) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dir ? path.join(dir, 'dawbot.db') : ':memory:');
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE, created INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS tokens (hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE IF NOT EXISTS codes (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, email TEXT NOT NULL,
      hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user, email));
    CREATE TABLE IF NOT EXISTS usage (who TEXT NOT NULL, day TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (who, day, kind));
    CREATE TABLE IF NOT EXISTS states (user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, rev INTEGER NOT NULL, json TEXT NOT NULL);
  `);
  const q = (sql) => db.prepare(sql);

  const newToken = (user) => {
    const token = `dbt_${randomBytes(32).toString('base64url')}`;
    q('INSERT INTO tokens (hash, user) VALUES (?, ?)').run(sha(token), user);
    return token;
  };
  const used = (who, kind) => q('SELECT n FROM usage WHERE who = ? AND day = ? AND kind = ?').get(who, dayOf(now()), kind)?.n ?? 0;

  return {
    createUser() {
      const id = randomUUID();
      q('INSERT INTO users (id, created) VALUES (?, ?)').run(id, now());
      return { id, token: newToken(id) };
    },
    userFor: (token) => q('SELECT users.id, users.email FROM tokens JOIN users ON users.id = tokens.user WHERE tokens.hash = ?').get(sha(token)) ?? null,
    signOut: (token) => void q('DELETE FROM tokens WHERE hash = ?').run(sha(token)),
    deleteUser: (id) => void q('DELETE FROM users WHERE id = ?').run(id),

    // Counts one use of `kind` today. Returns false, without counting, when `limit` is already reached.
    take(who, kind, limit) {
      if (used(who, kind) >= limit) return false;
      q('INSERT INTO usage (who, day, kind, n) VALUES (?, ?, ?, 1) ON CONFLICT (who, day, kind) DO UPDATE SET n = n + 1').run(who, dayOf(now()), kind);
      return true;
    },
    giveBack: (who, kind) => void q('UPDATE usage SET n = n - 1 WHERE who = ? AND day = ? AND kind = ? AND n > 0').run(who, dayOf(now()), kind),
    used,

    startSignIn(user, email) {
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      q('INSERT OR REPLACE INTO codes (user, email, hash, expires, tries) VALUES (?, ?, ?, ?, 0)').run(user, email, sha(`${user}:${email}:${code}`), now() + CODE_MINUTES * 60_000);
      return code;
    },
    // Right code: the email joins this account, or this phone moves to the account that already has it.
    finishSignIn(user, email, code) {
      const row = q('SELECT hash, expires, tries FROM codes WHERE user = ? AND email = ?').get(user, email);
      if (!row || row.expires < now() || row.tries >= CODE_TRIES) return null;
      if (!timingSafeEqual(Buffer.from(row.hash), Buffer.from(sha(`${user}:${email}:${code}`)))) {
        q('UPDATE codes SET tries = tries + 1 WHERE user = ? AND email = ?').run(user, email);
        return null;
      }
      q('DELETE FROM codes WHERE user = ?').run(user);
      const owner = q('SELECT id FROM users WHERE email = ?').get(email);
      if (!owner) {
        // Changing to a new address keeps the account, so its backup follows.
        q('UPDATE users SET email = ? WHERE id = ?').run(email, user);
        return { id: user, token: newToken(user) };
      }
      return { id: owner.id, token: newToken(owner.id) };
    },

    getState(user) {
      const row = q('SELECT rev, json FROM states WHERE user = ?').get(user);
      return row ? { rev: row.rev, state: JSON.parse(row.json) } : { rev: 0, state: null };
    },
    // Saves only over the revision the phone last saw, so two phones can't overwrite each other.
    putState(user, rev, state) {
      const json = JSON.stringify(state);
      const done = rev === 0
        ? q('INSERT OR IGNORE INTO states (user, rev, json) VALUES (?, 1, ?)').run(user, json)
        : q('UPDATE states SET rev = rev + 1, json = ? WHERE user = ? AND rev = ?').run(json, user, rev);
      return Number(done.changes) === 1 ? rev + 1 : null;
    },
    close: () => db.close(),
  };
}
