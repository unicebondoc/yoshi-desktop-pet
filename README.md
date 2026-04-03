# Yoshi Desktop Pet 🦕

A cute desktop dino who lives at the bottom of your screen, watches what you're doing, and makes witty AI-powered comments about it.

## Features

- Transparent, always-on-top, click-through window — never blocks your work
- Animated pixel-art dino: idle, walking, sleeping, talking, and surprised states
- Every 2–10 minutes (configurable), Yoshi takes a screenshot and comments on what you're doing
- Playful mode adds random tricks/poses and occasional wellness nudges
- Light cursor-awareness: Yoshi turns toward your pointer and can do short follow hops
- Interactive speech bubble with anime/pixel themes and quick chat replies
- Bubble mini-chat includes quick reply chips and last-3 message history
- System tray only — no Dock icon
- 4 personality modes: Sassy, Sweet, Chaotic, Sleepy
- Settings window for API key, frequency, and mood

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

### 3. Run

```bash
npm start
```

Yoshi will appear in your **menu bar** as 🦕. Click it to access settings.

On first run, open **API Key Settings** from the tray menu and paste your MiniMax API key.

### macOS Screen Recording Permission

The first time Yoshi tries to take a screenshot, macOS will prompt you to grant screen recording permission. Go to:

> System Settings → Privacy & Security → Screen Recording → enable Yoshi Desktop Pet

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
- Optional `.env` is for local development; keep it out of version control.
- Screen recording permission is required if you later enable real screenshot-based comments; review what you send to any AI provider.

## Troubleshooting

**Yoshi asks for an API key** — Open tray → API Key Settings and enter your key.

**No comments appear** — Check that screen recording permission is granted in System Settings.

**Yoshi is invisible** — The window sits at the very bottom of your primary display. If you have a Dock, the dino lives just above it.
