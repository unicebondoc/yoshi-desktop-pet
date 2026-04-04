# Yoshi Desktop Pet 🦕

A cute desktop dino who lives at the bottom of your screen, watches what you're doing, and makes witty AI-powered comments about it.

## Features

- Transparent, always-on-top, click-through window — never blocks your work
- Animated pixel-art dino: idle, walking, sleeping, talking, and surprised states
- Every 2–10 minutes (configurable), Yoshi captures your primary display (with **Screen Recording** permission) and sends that image to the model so comments reflect what’s on screen
- Playful mode adds random tricks/poses and occasional wellness nudges
- Light cursor-awareness: Yoshi turns toward your pointer and can do short follow hops
- Interactive speech bubble with anime/pixel themes and quick chat replies
- Bubble mini-chat includes quick reply chips and last-3 message history
- System tray only — no Dock icon
- 4 personality modes: Sassy, Sweet, Chaotic, Sleepy
- Settings window for API key, frequency, and mood
- Optional **n8n-claw** integration: POST JSON to your n8n Webhook (memory, Telegram, tasks stay in n8n)

## Setup

### 1. Clone and install

```bash
git clone <your-repo>
cd yoshi-desktop-pet
npm install
```

### 2. Get a MiniMax API key

1. Sign up at [MiniMax](https://www.minimax.io/) and create an API key in their developer console (the app calls MiniMax’s Anthropic-compatible endpoint).
2. Paste the key in Yoshi’s **Settings** window, or copy `.env.example` to `.env` and set `MINIMAX_API_KEY=` for local runs only.
3. **Never commit** `.env` or real keys — it is listed in `.gitignore`.

### 3. n8n-claw (optional)

Yoshi can call an n8n **Webhook** workflow from the main process (never from the pet window). Your workflow can branch to Telegram, memory, and task nodes as you already have.

**Modes (Settings):**

| Mode | Behavior |
|------|----------|
| **Off** | MiniMax only (default). |
| **Events** | Sends `POST` with `event`, `clientId`, `context`, `history`, and `text` (chat) to n8n; on-screen replies still come from MiniMax (needs API key). |
| **Proxy** | Waits for n8n **Respond to Webhook** JSON; uses `reply` for the bubble. MiniMax optional if you enable fallback. |

**Outbound JSON (Yoshi → n8n):**

- `event`: `"chat"` | `"ambient"` | `"lifecycle"`
- `clientId`: stable UUID per install (for memory keying)
- `context`: `{ mood, customPersonality }` (no API keys)
- `text`: user message when `event` is `chat`
- `history`: last messages `{ role, content }[]` (trimmed)
- `screenshotImageBase64` + `screenshotMediaType` (`image/jpeg` or `image/png`) when capture succeeds
- `screenshotJpegBase64` / `screenshotPngBase64`: set when the image is JPEG or PNG (for older workflows)
- `detail`: e.g. `app_ready` when `event` is `lifecycle`

**Response (n8n → Yoshi, proxy / ambient):**

Use a **Respond to Webhook** node returning JSON, for example:

```json
{ "reply": "Yoshi says hi from n8n!", "tasks": [] }
```

`tasks` is optional (`{ id, title, done? }[]`) for future UI. Optional `error` string is logged if present.

**Security:** Use **HTTPS** only. Optional secret is sent as `Authorization: Bearer <secret>`. You can set `N8N_WEBHOOK_URL` and `N8N_WEBHOOK_SECRET` in `.env` (see [.env.example](.env.example)). Do not commit real URLs/secrets.

See [n8n Webhook docs](https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.webhook/).

### 4. Run

```bash
npm start
```

Yoshi will appear in your **menu bar** as 🦕. Click it to access settings.

On first run, open **API Key Settings** from the tray menu and paste your MiniMax API key.

### macOS Screen Recording Permission

In the sidebar open **Privacy & Security**. On the **right**, open **Screen & System Audio Recording** (macOS 14 Sonoma and newer). Older macOS may still say **Screen Recording** — same page.

Turn **on** the switch for this app:

- **Built app (.app / .dmg):** **Yoshi Desktop Pet**
- **`npm start` / dev:** **Electron** (not “Yoshi”)

Use the tray **Screen Recording settings…** (opens System Settings and a short guide) or Settings → **Open settings** / **Copy path**. If the app is missing, use **Wake Up Yoshi** once or the **+** button to add **Electron** / Yoshi manually.

## Build a .dmg

```bash
npm run build
```

The `.dmg` will appear in `dist/`. This builds for both Apple Silicon (arm64) and Intel (x64).

For a quick local test without creating a .dmg installer:

```bash
npm run pack
```

## Project Structure

```
src/
  main/
    main.js              # Electron main process
    preload.js           # Preload for pet window
    settings-preload.js  # Preload for settings window
    tray.js              # System tray setup
    screenshot.js        # desktopCapturer wrapper
    ai.js                # MiniMax API integration
    n8n-bridge.js        # HTTPS POST to n8n webhooks
    icon-generator.js    # Pure-JS PNG encoder for tray icon
  renderer/
    index.html           # Transparent overlay window
    styles.css
    sprites.js           # Programmatic pixel-art dino (Canvas 2D)
    bubble.js            # Speech bubble component
    pet.js               # Animation state machine
  settings/
    settings.html        # Settings window
    settings.js
scripts/
  generate-sprites.js    # Creates assets dir + exports tray icon PNG
```

## Tray Menu

| Item | Description |
|------|-------------|
| 🐾 Wake Up Yoshi | Force a screenshot + comment right now |
| Comment Frequency | 2 / 3 / 5 / 10 minutes |
| Yoshi's Personality | Sassy / Sweet / Chaotic / Sleepy |
| API Key Settings | Opens settings window |
| Start at Login | Toggle login item |
| Quit Yoshi | Exit the app |

## Customising the AI Prompt

Edit `src/main/ai.js` and modify `SYSTEM_PROMPTS` to change Yoshi's personality.

## Screenshots

_Coming soon — add your own here!_

## Privacy & security

- The API key and chat are handled in the **main process** only. The pet overlay does not receive your key over IPC.
- MiniMax API key and n8n webhook secret are stored in your **OS keychain** (`keytar`), not in app config files.
- Optional `.env` is for local development; keep it out of version control.
- n8n webhook URL is stored in Settings; webhook secret is stored in keychain. Neither is exposed to the pet renderer over IPC.
- **Ambient comments** and **bubble chat replies** each send a fresh downscaled JPEG of your primary display to MiniMax when Screen Recording works (and `screenshotJpegBase64` on `chat` / `ambient` events to n8n). Treat that like sharing your screen with the model. Payloads to n8n may include chat text, mood context, and the screenshot—only enable **Proxy** toward endpoints you trust.
- A local pre-commit secret scanner is included at `.githooks/pre-commit` using `gitleaks` and `.gitleaks.toml`.
- Install once (if needed): `brew install gitleaks && cp .githooks/pre-commit .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit`.
- GitHub Actions enforce CI on push/PR: secret scan + unit tests (`.github/workflows/ci.yml`).

## Troubleshooting

**Yoshi asks for an API key** — Open tray → API Key Settings and enter your key.

**No comments appear** — Check that screen recording permission is granted in System Settings.

**Comments feel random / not about your screen** — Screen Recording must be allowed for Yoshi; otherwise only text prompts are sent (no image). Check the terminal for `[Yoshi] Screenshot:` warnings.

**macOS + empty or flaky captures** — Recent Electron/Chromium builds can return empty `desktopCapturer` thumbnails ([Electron #44504](https://github.com/electron/electron/issues/44504)). This app disables the affected feature flags on macOS by default so screenshots are reliable. If you need the new capture stack, set `YOSHI_USE_NEW_SCREEN_CAPTURE=1` in `.env`.

**Still no vision after allowing Screen Recording** — Run with `YOSHI_DEBUG_SCREEN=1 npm start` and confirm you see `[Yoshi] Screenshot ok`. Ambient chat uses MiniMax’s **native** `chatcompletion_v2` with your screen image. Defaults try **M2.x** IDs (`MiniMax-M2.7` first) because some accounts reject `MiniMax-Text-01` / `MiniMax-VL-01` with token-plan errors. Set `MINIMAX_VISION_MODEL` in `.env` to force one id. With `YOSHI_DEBUG_VISION=1`, the terminal logs request model, success/fallback, and token `usage`.

**Yoshi is invisible** — The window sits at the very bottom of your primary display. If you have a Dock, the dino lives just above it.
