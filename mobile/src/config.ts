// App-wide settings. EXPO_PUBLIC_* values come from mobile/.env (see .env.example) or the EAS build profile.
export const PLUGIN_URL = 'https://dawbot.ai';

// DAWbot's backend on Supabase (supabase/ in this repo). Offline the app still records, plays, saves and exports;
// anything that needs the backend (AI, samples, backup, chat) says it can't be reached.
export const API_URL = (process.env.EXPO_PUBLIC_DAWBOT_API_URL ?? 'https://yxjuryrzqwvfzqiogkum.supabase.co/functions/v1/dawbot').replace(/\/+$/, '');
