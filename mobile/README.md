# DAWbot mobile (Expo / React Native)

The phone half of dawbot: **learn and sketch on the go**. The plugin (`../Source`) is the AI agent
inside the DAW; this app teaches with short lessons, captures ideas, and hands projects over to
the plugin ("Send to studio").

Built with Expo SDK 58, Expo Router, TypeScript, `lucide-react-native` icons, and Inter / DM Sans fonts.
Screens match the design canvas "DAWbot mobile app — screens" one for one.

## Run it

```bash
cd mobile
npm install
npx expo start          # press i (iOS simulator), a (Android) or scan the QR code with Expo Go
npm run web             # or try it in a browser
```

Checks:

```bash
npm run typecheck       # tsc --noEmit
npm run lint            # expo lint
npm run test:data       # lesson chords match the piano keys they light up
npm run test:persist    # saving and restoring, with synthetic broken, newer-version and failing storage
```

## Screens and routes

| Flow | Route | File |
| --- | --- | --- |
| Welcome | `/onboarding` | `src/app/onboarding/index.tsx` |
| Pick your DAW · level · goals | `/onboarding/daw`, `/level`, `/goals` | `src/app/onboarding/*.tsx` |
| Create account · link your studio | `/onboarding/account`, `/link` | `src/app/onboarding/*.tsx` |
| Home (tab) | `/home` | `src/app/(tabs)/home.tsx`: studio status, continue learning, capture, recent ideas, projects |
| Learn (tab) | `/learn` | `src/app/(tabs)/learn.tsx`: daily goal and the unit's lessons as a list |
| Lesson start sheet | `/lesson/start` | transparent modal |
| Lessons: build the chord · ear training · put steps in order | `/lesson/chord`, `/listen`, `/order` | with right / wrong result trays |
| Lesson complete | `/lesson/complete` | awards XP, offers "Send to studio" |
| Streak & achievements · weekly league | `/streak`, `/league` | |
| All ideas (from Home) | `/ideas` | `src/app/ideas/index.tsx` |
| Record a hum · hum to MIDI · chord sketch · beat sketch | `/ideas/record`, `/hum`, `/chords`, `/beat` | |
| All projects (from Home) · project detail · new project | `/projects`, `/projects/[id]`, `/projects/new` | |
| Send to studio · saved answer from the plugin | `/projects/send`, `/projects/saved` | |
| DAWbot chat (tab) | `/ask` | theory and sound questions; DAW-specific help lives in the plugin |
| Profile (tab) · settings | `/profile`, `/settings` | Profile → Appearance switches Automatic, Light or Dark |

## Project layout

```
src/app/            routes (Expo Router); _layout.tsx loads fonts and the store
src/components/     ui.tsx (page titles, section labels, list rows, buttons, chips, piano, waveform), TabBar.tsx (floating tab bar), lesson.tsx, ideas.tsx
src/theme.ts        light and dark colour tokens; src/scheme.tsx picks one from Profile → Appearance or the phone setting
src/data/           lesson content
src/store.tsx       app state (DAW, goals, streak, XP, ideas, projects), saved on the device
src/data/persist.ts save format, validation and recovery rules for the stored state
src/theme.ts        colors, fonts, type scale (shared with the plugin's look)
assets/images/      robot renders, logo, DAW icons
```

## What's mocked (next steps)

Search the code for `TODO(` to find each one.

- **Accounts:** Sign in with Apple / Google / email (`onboarding/account.tsx`).
- **Plugin sync:** pairing code, "Send to studio" and project sync need endpoints on the DAWbot API
  (`server/`), which the plugin polls on launch.
- **Audio:** recording, playback of lesson loops and sketches (`expo-audio`), and hum-to-MIDI on the
  server.
- **Ask:** wire to `server/coach.mjs` with a mobile mode (no screen capture, no DAW actions).
- **Persistence:** the store is saved on the device under `dawbot.store` (`expo-sqlite`'s `localStorage` on iOS and
  Android, the browser's on web). Saved data that can't be read or is partly invalid is copied to a
  `dawbot.store.kept.<length>-<hash>` key, named after its content, and read back before anything replaces it.
  Keeping the same text again reuses that copy; any other text at that key makes the app read-only. Kept copies are
  never overwritten or deleted. A save from a newer app version is never written over, and storage problems show a
  notice above every screen. Settings → Kept copies lists them (older time-named ones included) and shows one copy's size and first
  20,000 characters when you select it. That screen is read-only: copies can't be restored, edited, deleted,
  copied or exported from the app, and nothing syncs to the API.
- **Several web tabs:** only one tab saves at a time. Each tab asks the browser's Web Locks API for the
  `dawbot.store` lock once. The tab that gets it reads the save again and does any recovery and every write while
  holding it. Every other tab shows that DAWbot is open in another tab and refuses changes. While a tab is waiting
  for the browser's answer, an overlay blocks taps and keyboard input and the page underneath is `inert`; nothing
  tried meanwhile is applied later. If the browser has no Web Locks, the request fails, or there's no answer within
  3 s, the tab is read-only. A tab that loses the lock while open (another script takes it with `steal`) turns
  read-only. Closing or reloading the owning tab frees the lock for the next tab that opens or reloads.
  This only coordinates tabs running this code: an older build, browser devtools or any other script writing
  `localStorage` directly is not covered. iOS and Android run one app instance and write directly.
- Leaderboard names are placeholders.

## Ship it

Use EAS (`npx eas-cli@latest build`, `submit`) to build and send to the App Store and Google Play.
Bundle IDs are `ai.dawbot.app` on both platforms (`app.json`).
