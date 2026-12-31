# DAWbot's backend

One Supabase function (`functions/dawbot`), a private database schema and a private file bucket. It holds the paid keys, so the
app never sees them.

## Add your keys

Open [the function secrets](https://supabase.com/dashboard/project/yxjuryrzqwvfzqiogkum/functions/secrets) and add these. They work
right away, with nothing to restart. Each part of the app switches on when its key is there.

| Secret | Turns on | From |
| --- | --- | --- |
| `ELEVENLABS_API_KEY` | loops, sound effects, lesson voice | elevenlabs.io, Developers, API keys (music needs a paid plan) |
| `OPENAI_API_KEY` | AI MIDI and Ask DAWbot | platform.openai.com, the project that owns the manuals' vector store |
| `BREVO_API_KEY` | email sign-in | brevo.com, SMTP & API |
| `DAWBOT_MAIL_FROM` | email sign-in | the address codes come from; must be a verified sender in Brevo |

Never put a key in the app, in this repository or in a chat.

Optional: `ELEVENLABS_VOICE_ID`, `OPENAI_MODEL`, `OPENAI_MIDI_MODEL`, and the limits below.

## Limits

Each person has daily limits (10 loops, 30 sounds, 40 MIDI clips, 50 questions and so on, in `LIMITS` in `app.mjs`). Change one with a
secret such as `DAWBOT_LIMIT_MUSIC=20`. Everyone together is capped at 25 times that (`DAWBOT_EVERYONE_FACTOR`), so a bad day has
a ceiling. Each person can back up 200 MB (`DAWBOT_BACKUP_MB`). Supabase's free plan holds 1 GB in all and pauses a project after a
week without use, so move to the paid plan before launch.

## Work on it

```bash
cd supabase && npm install
TEST_DATABASE_URL=postgres://... npm test   # an empty throwaway Postgres; also needs ffmpeg
npx supabase link --project-ref yxjuryrzqwvfzqiogkum
npx supabase db push
npx supabase functions deploy dawbot
```

Everything is reached through the function. The tables have row level security with no policies, so Supabase's public keys open nothing.

## Settle before launch

- ElevenLabs' music terms don't allow building a music library for others without written approval.
- YouTube's terms don't allow downloading, and app stores reject apps that do it. Here it runs on the person's own computer and asks
  them to confirm their rights; leave it out of the store version.
