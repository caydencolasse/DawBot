# DAWbot.ai (JUCE)

An AI production coach that lives in your DAW. Ask a question and DAWbot looks at
your screen, **highlights exactly where to click**, walks you through it step by step,
generates **MIDI clips you drag straight onto a track**, and builds **plugin chains from
the plugins you actually own** (Serum, Valhalla, stock devices...).

```
┌──────────────── Your DAW (Ableton / Logic / FL / Cubase …) ───────────────┐
│  DAWbot plugin (VST3 / AU)                                                 │
│   • chat window             • reads host name, tempo, time signature      │
│   • step-by-step navigator  • drag-out MIDI clip tile                      │
└──────────────┬─────────────────────────────────────────────────────────────┘
               │ localhost socket (127.0.0.1:52817, JSON)
┌──────────────▼─────────────── DAWbot Helper (desktop app) ────────────────┐
│  • screen capture (ScreenCaptureKit on macOS, GDI on Windows)             │
│  • installed-plugin scan (file names only, never loads plugins)           │
│  • AI client: Claude or OpenAI, vision + structured JSON output           │
│  • transparent click-through overlay: pulsing highlight + step callout    │
└──────────────┬─────────────────────────────────────────────────────────────┘
               │ HTTPS
       Anthropic (dev) or DAWbot proxy → OpenAI Responses (see /server)
```

### Why a plugin + helper app, not just a plugin?
1. **Drawing over the DAW.** A plugin window can't draw on top of the DAW's arrangement view or
   piano roll. The helper owns a transparent, click-through, always-on-top overlay window.
2. **Permissions.** macOS grants Screen Recording per app. With a helper, the user approves
   *DAWbot Helper* once instead of approving Ableton, Logic, FL, and so on separately. Logic also runs AUs
   out-of-process on Apple silicon, where capture permission inside the plugin gets messy.
3. **Stability.** Network calls and image encoding stay out of the DAW's process.

## Project layout
```
CMakeLists.txt              builds both targets; fetches JUCE 8 automatically
Source/Shared/              Protocol.h (IPC messages), MidiClip (AI notes -> .mid)
Source/Plugin/              PluginProcessor, PluginEditor, HelperConnection, MidiDragTile
Source/Helper/              Main (app + settings window), HelperServer (IPC),
                            AIClient + CoachPrompt (system prompt + JSON schema),
                            ScreenCapture_{mac.mm,win.cpp,stub.cpp}, Overlay, PluginScanner, Config
server/proxy.mjs            dev API proxy for the plugin's chat: holds your API keys, checks user tokens, meters usage
supabase/                   the phone app's backend: a Supabase function, database and file storage. See supabase/README.md
desktop/                    DAWbot Sync: keeps a folder per phone project on your computer. See desktop/README.md
mobile/                     DAWbot mobile app (Expo / React Native): lessons, idea capture, projects that sync
                            to the plugin. See mobile/README.md
website/                    DAWbot.ai waitlist landing page (static + Vercel function that saves signups
                            to Brevo). See website/DEPLOY.md
```

## Build
Requirements: CMake ≥ 3.22, plus **Xcode 15+** (macOS) or **Visual Studio 2022** (Windows).
Screen capture needs **macOS 14+**; everything else runs on macOS 11+.

```bash
# macOS
cmake -B build -G Xcode
cmake --build build --config Release

# Windows (Developer PowerShell)
cmake -B build -G "Visual Studio 17 2022"
cmake --build build --config Release
```
Builds stay in `build/DawBot_artefacts/<configuration>/` by default. To install plugin bundles into your local plugin folders during a build, configure with `-DDAWBOT_COPY_PLUGIN_AFTER_BUILD=ON`.
With Unix Makefiles or Ninja on macOS, JUCE changes some bundles after signing them, so `codesign --verify` fails on the AU, VST3, Standalone and Helper. For local testing, configure with `-DDAWBOT_ADHOC_SIGN=ON` to re-sign them ad hoc (no developer identity) after the last build step. It is off by default, does nothing on Windows or Linux, and is ignored with the Xcode generator, which signs bundles itself. Bundles copied by `DAWBOT_COPY_PLUGIN_AFTER_BUILD` are not covered by this step.
The helper is at `build/DawBotHelper_artefacts/Release/`. Move it to `/Applications`
(macOS) or `C:\Program Files\DAWbot\` (Windows) so the plugin's **Launch Helper** button can find it.

Validate the AU for Logic: `auval -v aufx Dbt1 Dwbt`

## First run
1. For **OpenAI**, start the server below, then choose OpenAI in **DAWbot Helper**, enter its Base URL and DAWbot token, and click **Save**. OpenAI keys are server-only. For Claude development, use the Anthropic key field or `ANTHROPIC_API_KEY`.
2. macOS: click **Grant Screen Recording**, enable DAWbot Helper, and relaunch it.
   *Dev tip:* code-sign your builds with a stable identity. Unsigned rebuilds look like a new app
   to macOS, which then asks for permission again.
3. In your DAW, put **DAWbot** on any track (it passes audio through untouched) and open it.
4. Ask something like: *"Show me how to draw an E minor chord progression"*. Then use ◀ ▶ to move through
   the highlighted steps and drag the MIDI tile onto a MIDI track.

## How a question flows
1. The plugin sends the question, selected DAW/version, tempo, time signature and preferences to the helper. Set the combined **Default DAW and version** field in Settings (for example, `Ableton Live 12`). If blank, host detection supplies the DAW name but may not supply a version.
2. The helper captures the display under the mouse (excluding its own overlay), downsizes it to
   1280 px, and JPEG-encodes it.
3. The model receives the screenshot, the session context, the installed-plugin list and the last few turns.
   Output is forced into a schema: `answer`, `steps[{instruction, target box}]`, `midi`, `plugin_chain`.
   - Claude: a forced tool call (`tool_choice`) with the schema as `input_schema`.
   - OpenAI: the Helper calls `/v1/coach` on the DAWbot proxy. The server calls the Responses API with `text.format: json_schema`, searches the uploaded manuals first and falls back to web search when needed. Actual citation filenames/URLs and a web-source label are appended to the answer.
4. Target boxes are mapped from screenshot pixels to screen coordinates. The overlay then highlights
   step 1, and the plugin shows the answer, the step navigator and the MIDI tile.

## Known limits (Phase 1)
- **Highlight accuracy** depends on the model's visual grounding. Big, clearly labelled controls work
  well; tiny icons may be off by a few pixels. The prompt tells the model to return `null`
  rather than guess. Phase 1.5: add per-DAW UI maps and a "Was this the right spot?" correction loop.
- The overlay doesn't appear over a DAW in macOS **full-screen mode** (a separate Space). Use a normal window.
- Pro Tools needs **AAX**: add `AAX` to `FORMATS` after you join the Avid developer program
  and set up PACE signing.
- OpenAI keys are neither loaded nor saved by the Helper. Existing OpenAI keys in an old `config.json` are ignored; clicking Save with OpenAI selected clears that legacy field. Claude development keys and DAWbot tokens still use plaintext local configuration.
- Workspace data is saved per plugin instance in the DAW session. It is not a cross-session account or cloud library. See the native UI section below for limits.

## Plugin chat server

`server/proxy.mjs` (Node 22.13+, no npm dependencies) answers the plugin's chat. The phone app doesn't use it: its backend is in [supabase/](supabase/README.md), which also holds the shared coach.

Configure `OPENAI_API_KEY` in the **server environment or secret manager**, using a key from the project that owns vector store `vs_6afb8de47e788191b4de19291ee3d6ea`. Configure `DAWBOT_DEV_TOKENS` with your own nonempty random token (comma-separated for multiple users). Do not commit either secret or put an OpenAI key in the Helper, the phone app, browser code, or a public environment variable.

```bash
# After configuring OPENAI_API_KEY and DAWBOT_DEV_TOKENS securely:
node server/proxy.mjs
```

The server listens on `127.0.0.1:8787` unless `HOST` says otherwise. In Helper choose **OpenAI**, set **Base URL** to `http://localhost:8787`, and enter the matching **DAWbot token**. Remote servers must use HTTPS. Helper config lives at `~/Library/Application Support/DawBot/config.json` on macOS or `%APPDATA%\DawBot\config.json` on Windows. The OpenAI model is server-owned (`OPENAI_MODEL`, default `gpt-6.2-sol`); the Helper's model/key fields are disabled for OpenAI.

Each question carries the Settings DAW/version string, conversation history, session preferences and optional screenshot. The first Responses call forces `file_search` against the existing store. Instructions prioritize the matching DAW/version manual and require `needs_web` if it cannot answer. A second call forces `web_search` only when the first answer needs it or has no file citations. Each call uses `store: false`. Source labels come from API annotations, not model-invented filenames. Web answers are labelled and have source URLs; an answer without verifiable sources is withheld. Existing steps/MIDI remain supported. No new uploads or vector-store metadata changes are made.

Manual/version matching and answer sufficiency are model judgments, not metadata filters: existing store metadata is unknown. Inspect the cited filename, especially when versions differ. This minimal route does not combine manual and web passages in one answer: a fallback answer is explicitly web-sourced. The local attachment picker remains local-only.

The plugin's routes still use shared development tokens with no credit ledger, so don't give those tokens to customers. The old `/v1/chat/completions` proxy path is replaced by `/v1/coach`. Claude's `/v1/messages` path remains available.

### Integration checks

```bash
node --test server/*.test.mjs
# Requires a real OPENAI_API_KEY; makes billable Responses/file/web search calls:
node server/smoke-test.mjs
```

The smoke test asks one PDF-manual question and one current-release question. It asserts a PDF citation for the former and a web label/URL for the latter, and prints the answers for inspection. Defaults to Ableton Live 12; set `DAWBOT_TEST_DAW` and `DAWBOT_TEST_MANUAL_QUESTION` if a different manual exists in your store. Automated regression tests use mock OpenAI responses and a real local HTTP endpoint; they do not prove live retrieval quality or account access.

Official API references: [file search](https://developers.openai.com/api/docs/guides/tools-file-search), [web search](https://developers.openai.com/api/docs/guides/tools-web-search).


## Native UI increment

The plugin now implements the [approved Figma direction](https://www.figma.com/design/lRVGvZEVGUkl50HOi49IOb?node-id=3-2) in JUCE, with the supplied logo, bundled Inter, charcoal surfaces and `#FA684A` orange.

- Home has four editable prompt suggestions and a composer with file picker/drop target.
- Chat uses the existing helper, a fixed composer, live step controls, copy/save actions and MIDI drag-out.
- Your Projects supports create, rename, delete, search, saved guides and saved conversations.
- Guides includes four starter articles; Tutorials includes one five-step lesson with progress. How-to offers DAW-aware question starters.
- History is a read-only list. Settings controls DAW/OS context, screen guidance, stock/paid recommendations, budget, experience, plugin list and history persistence.

Save the DAW session to keep the workspace. Up to 20 projects and 20 answers per project are supported, with a shared 1 MiB project budget and a 20,000-character limit per saved answer. Chat persistence keeps the latest 20 messages (up to 8,000 characters each); up to 20 recent conversations are retained, trimming the oldest persisted history to keep host state below 4 MiB. Disabling history excludes unsaved chats and drafts from future DAW saves; explicitly saved project answers remain. Existing DAW backups are unchanged.

**References are local only in this increment.** The + button accepts up to four supported files, each at most 50 MB. Only typed text is sent by the composer; file contents are not uploaded or analyzed. References clear on New chat, history clearing or session restore and are not persisted. Audio analysis, a content CMS, billing and syncing the plugin with the phone app remain separate work. There is no mobile teaser in the UI.

### Native regression checks

Close DAWbot Helper first so the localhost test double can use port 52817. Tests make no external AI calls and need a normal desktop process with local socket and temporary-file access.

```bash
cmake -S . -B build -DDAWBOT_BUILD_TESTS=ON
cmake --build build --config Debug --target DawBotTests
ctest --test-dir build -C Debug --output-on-failure
# Optional native render captures (pass an absolute output directory):
build/DawBotTests_artefacts/Debug/DawBotTests "$PWD/build/screenshots"
```

On macOS without full Xcode, use the Unix Makefiles generator and `-DCMAKE_BUILD_TYPE=Debug`. To build only the current Apple silicon architecture, add `-DCMAKE_OSX_ARCHITECTURES=arm64`. The default release architecture setting remains universal.

The suite exercises state validation/limits/privacy, project and learning flows, draft retention, resize behavior, host restore while an editor/request is active, file-reference validation and real localhost IPC with deterministic helper replies. It does not certify host-specific behavior in Logic/Ableton, external MIDI drag-and-drop, screen-capture permissions or live model responses.

[Implementation and verification notes](docs/ui-implementation.md) · [Asset provenance](Resources/README.md)
