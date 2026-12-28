// App-wide settings. EXPO_PUBLIC_* values come from mobile/.env (see .env.example) or the EAS build profile.
export const PLUGIN_URL = 'https://dawbot.ai';

// The DAWbot API (server/proxy.mjs in this repo, api.dawbot.ai in production). Chat stays off until it's set.
export const API_URL = (process.env.EXPO_PUBLIC_DAWBOT_API_URL ?? '').replace(/\/+$/, '');
// TODO(auth): replace with the signed-in user's token once accounts ship. Dev builds only.
export const API_TOKEN = process.env.EXPO_PUBLIC_DAWBOT_TOKEN ?? '';
