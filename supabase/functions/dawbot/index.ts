import postgres from 'postgres';
import { createApp } from './app.mjs';
import { createStorage } from './storage.mjs';

const env = Deno.env.toObject();
const keys = env.SUPABASE_SECRET_KEYS ? JSON.parse(env.SUPABASE_SECRET_KEYS) : {};
const app = createApp({
  env,
  sql: postgres(env.SUPABASE_DB_URL, { max: 2, idle_timeout: 10, prepare: false }),
  storage: createStorage({ url: env.SUPABASE_URL, key: keys.default ?? env.SUPABASE_SERVICE_ROLE_KEY }),
  // Keeps the function alive until the work is done, after the phone has its answer.
  // deno-lint-ignore no-explicit-any
  background: (work: Promise<unknown>) => (globalThis as any).EdgeRuntime.waitUntil(work),
});
Deno.serve(app);
