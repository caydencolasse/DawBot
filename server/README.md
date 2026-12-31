# DAWbot server

The phone app talks to this server, and only the server holds your paid keys. It is one Node 22.13+ program with no npm
dependencies. Accounts and backups live in `dawbot-data/` (a SQLite file plus the audio people back up).

## What needs what

Each feature switches itself on when its key or program is there. The app hides or explains anything that is off.

| In the app | Needs |
| --- | --- |
| Humming to MIDI, free sample library | `ffmpeg` |
| AI loops, sounds, lessons read aloud | `ELEVENLABS_API_KEY`, `ffmpeg` |
| AI MIDI, Ask DAWbot | `OPENAI_API_KEY` |
| Sign-in and backup | `BREVO_API_KEY` and `DAWBOT_MAIL_FROM` (a sender verified in Brevo) |
| YouTube import | `yt-dlp`, `ffmpeg` |

## Try it on your computer and phone

1. Install Node 22.13 or newer, then `ffmpeg` (Mac: `brew install ffmpeg yt-dlp`).
2. Make a file named `.env` in this folder. Git ignores it.

   ```
   ELEVENLABS_API_KEY=...
   OPENAI_API_KEY=...
   BREVO_API_KEY=...
   DAWBOT_MAIL_FROM=hello@yourdomain.com
   HOST=0.0.0.0
   ```

3. From the repo's top folder run `node --env-file=server/.env server/proxy.mjs`. It lists which features are on.
4. In `mobile/`, copy `.env.example` to `.env`, put in your computer's Wi-Fi address (like `http://192.168.1.20:8787`),
   run `npm install` and `npx expo start`, and scan the code with the Expo Go app. Phone and computer must share the Wi-Fi.

## Put it online

An app in the stores needs the server on an `https://` address.

- **Render:** choose New, then Blueprint, pick this repo and paste the keys it asks for. `render.yaml` sets up the rest,
  including a disk for accounts and backups. This is a paid plan, because free ones can't keep a disk.
- **Anywhere else:** build `server/Dockerfile`, mount a permanent disk at `/data`, and set the same variables. Back that disk up.

Then set `EXPO_PUBLIC_DAWBOT_API_URL` to the address for your app builds. Run one copy of the server: the data is on its disk.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `ELEVENLABS_VOICE_ID` | George | The voice that reads lessons |
| `OPENAI_MODEL`, `OPENAI_MIDI_MODEL` | `gpt-5` | Models for chat and for writing MIDI |
| `DAWBOT_DATA_DIR` | `./dawbot-data` | Where accounts and backups are kept |
| `DAWBOT_YOUTUBE` | on | `0` turns YouTube import off and hides it in the app |
| `DAWBOT_LIMIT_MUSIC` and `_SOUND`, `_SPEECH`, `_MIDI`, `_COACH`, `_YOUTUBE`, `_LIBRARY`, `_SEARCH`, `_HUM`, `_EMAIL` | 10, 30, 60, 40, 50, 15, 60, 60, 60, 5 | Uses per person per day |
| `DAWBOT_EVERYONE_FACTOR` | 25 | Everyone together gets this many times one person's limit, so a flood can't run up your bill |
| `DAWBOT_NEW_PHONES_PER_ADDRESS` | 20 | New phones per internet address per day |
| `TRUST_PROXY` | off | `1` when a host like Render sits in front, so the address above is the visitor's |
| `HOST`, `PORT` | `127.0.0.1`, `8787` | Where it listens |
| `FFMPEG_PATH`, `YTDLP_PATH` | found by name | Where those programs are |
| `DAWBOT_DEV_TOKENS`, `ANTHROPIC_API_KEY` | none | Only for the plugin's Helper |

## Rights, before you launch

- **AI loops:** ElevenLabs' [music terms](https://elevenlabs.io/eleven-music-model-specific-terms) set what each plan
  allows. API access starts at Starter, releasing on streaming services at Creator, and building a music library for
  others needs their written approval. Ask them to confirm that your plan covers an app whose users export and release loops.
- **Free library:** search is limited to CC0, public domain and CC BY sounds. The app keeps the credit line that CC BY needs.
- **YouTube:** its terms generally don't allow downloads, app stores reject apps for it, and it often blocks hosted
  servers. The app makes people confirm they have the right to the audio, which doesn't change those terms. Keep it for
  private use (`DAWBOT_YOUTUBE=0` for anything public).

## Checks

`node --test server/*.test.mjs` runs the real server, database and ffmpeg with stand-ins for the paid services.
`node server/smoke-test.mjs` asks OpenAI two real questions and costs a little.
