// App-wide settings. EXPO_PUBLIC_* values come from mobile/.env (see .env.example) or the EAS build profile.
export const PLUGIN_URL = 'https://dawbot.ai';

// The DAWbot server (server/ in this repo). Without it the app still plays, saves and exports what's made on the phone;
// anything that needs the server (AI, humming to MIDI, samples, backup, chat) says it's not connected.
export const API_URL = (process.env.EXPO_PUBLIC_DAWBOT_API_URL ?? '').replace(/\/+$/, '');
