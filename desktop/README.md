# DAWbot Sync

Runs on your computer and keeps a folder for every project you make on your phone, in `Music/DAWbot`.
It also fetches audio from a YouTube link when you ask for it on the phone.

## Start it

1. Install [Node.js](https://nodejs.org) 22.18 or newer.
2. On a Mac, double-click `DAWbot Sync.command`. Anywhere else, run `node desktop/sync.mjs`.
3. In the app, open Settings, Your computer, tap **Get a code**, and type the code into the window.

Keep the window open while you work. `node desktop/sync.mjs --unlink` forgets the computer.
To fetch from YouTube it needs two more free tools, which it names when it starts. Only fetch audio you have the right to use:
YouTube's terms don't allow downloading without permission.

To split a sample into drums, bass, vocals and the rest, turn on **Split into parts** on the sample in the app. It needs one
more free tool, which DAWbot Sync names when you first ask for a split. The first split also downloads that tool's model. Splitting runs on your computer and takes about as long as the sample, or a bit more.

## What it writes

```
Music/DAWbot/
  Night Drive/
    project.json      the name, tempo, key, sections and every idea, for the plugin
    Samples/          loops, sounds and samples, and their parts, like Rain (drums).wav
    Recordings/       what you hummed
    MIDI/             chords, beats, melodies
  Loose ideas/        ideas that aren't in a project
```

Files are never moved or deleted, because a DAW session may be using them. When you rename or delete something on the phone,
only `project.json` changes. If you edited a file here, the phone's next version is saved beside it.

`project.json` has `format: 1`, and file paths in it are relative to its own folder. A file's `role` is `midi`, `audio`,
`drums`, `bass`, `vocals` or `other`.

## For developers

`node --test desktop/sync.test.mjs` (needs ffmpeg). `DAWBOT_API_URL`, `DAWBOT_FOLDER` and `DAWBOT_SYNC_FILE` override the
backend, the folder, and where this computer's key is kept (`~/.dawbot/sync.json`).
