# DAWbot mobile (Expo / React Native)

The phone half of dawbot: **learn and sketch on the go**. The plugin (`../Source`) is the AI agent
inside the DAW; this app teaches with short lessons, captures ideas (humming, chords, beats, AI loops, samples), and exports MIDI and audio for any DAW.

Built with Expo SDK 58, Expo Router, TypeScript, `lucide-react-native` icons, and Inter / DM Sans fonts.
The look follows the design canvas "DAWbot mobile app — screens".

## Run it

```bash
cd mobile
npm install
npx expo start          # press i (iOS simulator), a (Android) or scan the QR code with Expo Go
npm run web             # or try it in a browser
```

AI, humming to MIDI, samples, chat and backup need the DAWbot server. Start it ([../server/README.md](../server/README.md)),
copy `.env.example` to `.env`, put the server's address in it and restart Expo. Without a server the app says what isn't
connected; lessons, chords, beats, notes, projects and exports work on the phone alone.

Checks:

```bash
npm run typecheck       # tsc --noEmit
npm run lint            # expo lint
npm run test            # all of the tests below
npm run test:data       # every lesson exercise has a playable, correct answer
npm run test:music      # notes, MIDI files, the built-in instruments and zip files
npm run test:sync       # merging changes from two phones
npm run test:persist    # saving and restoring, with synthetic broken, newer-version and failing storage
```

## Screens and routes

| Flow | Route | File |
| --- | --- | --- |
| Welcome | `/onboarding` | `src/app/onboarding/index.tsx` |
| Pick your DAW · level · goals | `/onboarding/daw`, `/level`, `/goals` | `src/app/onboarding/*.tsx` |
| Your name · get the plugin | `/onboarding/account`, `/link` | `src/app/onboarding/*.tsx`; finishing sets `onboarded`, so later launches open on Home |
| Home (tab) | `/home` | `src/app/(tabs)/home.tsx`: studio status, continue learning, capture, recent ideas, projects |
| Learn (tab) | `/learn` | `src/app/(tabs)/learn.tsx`: daily goal and the unit's lessons as a list |
| Lesson start sheet | `/lesson/start` | transparent modal |
| Lesson player | `/lesson/play?id=` | teaching cards, multiple choice, ear training, piano and step-ordering; a wrong answer comes back at the end |
| Lesson complete | `/lesson/complete` | XP, answers right first time and time spent |
| Streak & achievements | `/streak` | computed from real progress |
| All ideas · one idea | `/ideas`, `/ideas/[id]` | play, rename, place in a project, share as MIDI or audio |
| Hum | `/ideas/record`, `/ideas/hum` | records up to 60 s, then shows the notes the server found |
| Chord sketch · beat sketch · text note | `/ideas/chords`, `/beat`, `/note` | played by the instruments in `src/audio` |
| Create with AI | `/create` | audio loops, sounds and MIDI |
| Find a sample | `/samples` | free library (Openverse), or a YouTube link when the server allows it |
| All projects (from Home) · project detail · new project | `/projects`, `/projects/[id]`, `/projects/new` | song map, and one zip with a folder per section |
| DAWbot chat (tab) | `/ask` | calls `POST /v1/coach` (`src/data/coach.ts`); asks the server's coach |
| Account | `/account` | email-code sign-in, backup, sign out, delete account |
| Profile (tab) · settings | `/profile`, `/settings` | Profile → Appearance switches Automatic, Light or Dark |

## Project layout

```
src/app/            routes (Expo Router); _layout.tsx loads fonts and the store
src/components/     ui.tsx (page titles, section labels, list rows, buttons, chips, piano), sound.tsx (play buttons, piano roll, pickers), TabBar.tsx, lesson.tsx, ideas.tsx
src/audio/          the built-in instruments and playback
src/music/          theory, songs, MIDI and zip files (no React; tested in Node)
src/sync.tsx        backup between phones
src/theme.ts        light and dark colour tokens; src/scheme.tsx picks one from Profile → Appearance or the phone setting
src/data/           lesson content, the server's API, hum results
src/store.tsx       app state (name, DAW, goals, streak, XP, finished lessons, ideas, projects), saved on the device.
                    A new install starts empty; save version 1 (test builds) drops the old sample content on upgrade
src/config.ts       plugin link and DAWbot API settings (see .env.example)
src/data/persist.ts save format, validation and recovery rules for the stored state
src/theme.ts        colors, fonts, type scale (shared with the plugin's look)
assets/images/      robot renders, logo, DAW icons
```

## Not built yet

- **Plugin linking:** pairing the phone with the plugin and sending projects straight into it. For now, export MIDI and audio.
- **Lessons after Unit 1.** Add them in `src/data/lessons.ts`; `npm run test:data` checks them.
- **Payments.** The server limits how much each person can make per day, but nothing charges for it.

## How saving works

- **Persistence:** the store is saved on the device under `dawbot.store` (`expo-sqlite`'s `localStorage` on iOS and
  Android, the browser's on web). Saved data that can't be read or is partly invalid is copied to a
  `dawbot.store.kept.<length>-<hash>` key, named after its content, and read back before anything replaces it.
  Keeping the same text again reuses that copy; any other text at that key makes the app read-only. Kept copies are
  never overwritten or deleted. A save from a newer app version is never written over, and storage problems show a
  notice above every screen. Settings → Kept copies lists them (older time-named ones included) and shows one copy's size and first
  20,000 characters when you select it. That screen is read-only: copies can't be restored, edited, deleted,
  copied or exported from the app, and kept copies aren't backed up.
- **Several web tabs:** only one tab saves at a time. Each tab asks the browser's Web Locks API for the
  `dawbot.store` lock once. The tab that gets it reads the save again and does any recovery and every write while
  holding it. Every other tab shows that DAWbot is open in another tab and refuses changes. While a tab is waiting
  for the browser's answer, an overlay blocks taps and keyboard input and the page underneath is `inert`; nothing
  tried meanwhile is applied later. If the browser has no Web Locks, the request fails, or there's no answer within
  3 s, the tab is read-only. A tab that loses the lock while open (another script takes it with `steal`) turns
  read-only. Closing or reloading the owning tab frees the lock for the next tab that opens or reloads.
  This only coordinates tabs running this code: an older build, browser devtools or any other script writing
  `localStorage` directly is not covered. iOS and Android run one app instance and write directly.

## Ship it

Use EAS (`npx eas-cli@latest build`, `submit`) to build and send to the App Store and Google Play.
Bundle IDs are `ai.dawbot.app` on both platforms (`app.json`).
