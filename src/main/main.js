'use strict';

const crypto = require('crypto');
const {
  app, BrowserWindow, ipcMain, screen, shell, Menu, systemPreferences, dialog, clipboard, powerMonitor,
} = require('electron');
const path = require('path');

// macOS: Chromium’s ScreenCaptureKit thumbnail path can return empty bitmaps for getSources (electron#44504).
// Prefer legacy capture so ambient AI always gets a real screen frame. Opt out: YOSHI_USE_NEW_SCREEN_CAPTURE=1
if (process.platform === 'darwin' && !/^(1|true|yes)$/i.test(String(process.env.YOSHI_USE_NEW_SCREEN_CAPTURE || '').trim())) {
  app.commandLine.appendSwitch(
    'disable-features',
    [
      'ThumbnailCapturerMac:capture_mode/sc_screenshot_manager',
      'ScreenCaptureKitPickerScreen',
      'ScreenCaptureKitStreamPickerSonoma',
    ].join(','),
  );
}
try { require('dotenv').config({ path: path.join(__dirname, '../../.env') }); } catch (_) {}
const Store = require('electron-store');
const { setupTray } = require('./tray');
const { getAIComment, getAIReply } = require('./ai');
const { postToN8n, isValidN8nWebhookUrl } = require('./n8n-bridge');
const { takeScreenshot } = require('./screenshot');
const { openScreenRecordingSystemSettings } = require('./macos-screen-recording');
const { synthesizeMp3 } = require('./minimax-tts');
const {
  ACCOUNT_API_KEY,
  ACCOUNT_N8N_SECRET,
  getSecret,
  setSecret,
} = require('./secret-store');

// ── Single instance ──────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); process.exit(0); }

app.on('second-instance', () => {
  if (!app.isReady()) return;
  try {
    recoverPetOverlayAfterWake('second-instance');
  } catch (_) {}
});

// ── Hide from Dock immediately ───────────────────────────────────────────────
if (app.dock) app.dock.hide();

// ── Persistent storage ───────────────────────────────────────────────────────
const store = new Store({
  name: 'yoshi-config',
  // Non-sensitive preferences only. Secrets are stored in OS keychain via keytar.
  defaults: {
    commentFrequency: 180,
    mood: 'sassy',
    catStyle: 'classic',
    bubbleTheme: 'rpg',
    customPersonality: '',
    playfulMode: true,
    soundsEnabled: true,
    startAtLogin: false,
    windowX: -1,
    windowY: -1,
    appearanceResetDone: false,
    n8nWebhookUrl: '',
    n8nMode: 'off',
    n8nFallbackToMiniMax: true,
    n8nClientId: '',
    ttsEnabled: true,
    chatHistory: [],
  },
});

const secretState = {
  loaded: false,
  apiKey: '',
  n8nWebhookSecret: '',
};

async function loadSecretsIntoCache() {
  if (secretState.loaded) return;
  secretState.apiKey = await getSecret(ACCOUNT_API_KEY);
  secretState.n8nWebhookSecret = await getSecret(ACCOUNT_N8N_SECRET);
  secretState.loaded = true;
}

async function migrateLegacySecretsFromStore() {
  const legacyApiKey = String(store.get('apiKey') || '').trim();
  const legacyN8nSecret = String(store.get('n8nWebhookSecret') || '').trim();
  await loadSecretsIntoCache();
  try {
    if (legacyApiKey && !secretState.apiKey) {
      await setSecret(ACCOUNT_API_KEY, legacyApiKey);
      secretState.apiKey = legacyApiKey;
    }
    if (legacyN8nSecret && !secretState.n8nWebhookSecret) {
      await setSecret(ACCOUNT_N8N_SECRET, legacyN8nSecret);
      secretState.n8nWebhookSecret = legacyN8nSecret;
    }
  } catch (e) {
    console.warn('[Yoshi] key migration failed:', e.message);
  } finally {
    // Remove legacy fields from config regardless, to avoid accidental future exposure.
    if (store.has('apiKey')) store.delete('apiKey');
    if (store.has('n8nWebhookSecret')) store.delete('n8nWebhookSecret');
  }
}

async function getApiKey() {
  const fromEnv = (process.env.MINIMAX_API_KEY || '').trim();
  if (fromEnv) return fromEnv;
  await loadSecretsIntoCache();
  return secretState.apiKey || '';
}

/** Strip secrets before sending config to the pet overlay (untrusted renderer). */
function storePayloadForPetRenderer() {
  const {
    n8nWebhookUrl: _u,
    ...safe
  } = { ...store.store };
  return {
    ...safe,
    hasApiKey: !!(process.env.MINIMAX_API_KEY || secretState.apiKey),
    hasN8nWebhookSecret: !!(process.env.N8N_WEBHOOK_SECRET || secretState.n8nWebhookSecret),
  };
}

function getN8nWebhookUrl() {
  return (process.env.N8N_WEBHOOK_URL || store.get('n8nWebhookUrl') || '').trim();
}

async function getN8nWebhookSecret() {
  const fromEnv = (process.env.N8N_WEBHOOK_SECRET || '').trim();
  if (fromEnv) return fromEnv;
  await loadSecretsIntoCache();
  return secretState.n8nWebhookSecret || '';
}

function getN8nMode() {
  return store.get('n8nMode', 'off');
}

function n8nFallbackToMiniMax() {
  return store.get('n8nFallbackToMiniMax', true) !== false;
}

function ensureN8nClientId() {
  let id = store.get('n8nClientId');
  if (!id) {
    id = crypto.randomUUID();
    store.set('n8nClientId', id);
  }
  return id;
}

function n8nContextPayload() {
  return {
    clientId: ensureN8nClientId(),
    context: {
      mood: store.get('mood', 'sassy'),
      customPersonality: store.get('customPersonality', ''),
    },
  };
}

async function notifyN8nEventFireForget(event, extra = {}) {
  const url = getN8nWebhookUrl();
  if (getN8nMode() === 'off' || !isValidN8nWebhookUrl(url)) return;
  const body = { event, ...n8nContextPayload(), ...extra };
  const secret = await getN8nWebhookSecret();
  postToN8n({
    webhookUrl: url,
    secret,
    body,
  }).catch((e) => console.error('[Yoshi] n8n notify:', e.message));
}

const CHAT_HISTORY_CAP = 32;

function trimConversationHistory() {
  if (conversationHistory.length > CHAT_HISTORY_CAP) {
    conversationHistory = conversationHistory.slice(-CHAT_HISTORY_CAP);
  }
}

function persistChatHistory() {
  store.set('chatHistory', conversationHistory.slice(-30));
}

function loadPersistedChatHistory() {
  const saved = store.get('chatHistory');
  if (!Array.isArray(saved)) return [];
  return saved.filter(
    (m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
  );
}

async function openScreenRecordingWithGuide() {
  if (process.platform !== 'darwin') return;
  openScreenRecordingSystemSettings();
  const label = app.isPackaged ? 'Yoshi Desktop Pet' : 'Electron';
  await dialog.showMessageBox({
    type: 'info',
    title: 'Allow screen capture',
    message: `Turn on the toggle for “${label}”`,
    detail: [
      'On macOS 14 Sonoma and newer, this page is named “Screen & System Audio Recording” — not “Screen Recording”.',
      '',
      'Open System Settings → Privacy & Security → that item. Scroll the app list; dev runs appear as “Electron”.',
      '',
      'If nothing appears: use Wake Up Yoshi once, then click + (if shown) and pick the app from your Electron or Yoshi install.',
      '',
      `Executable (for matching the list):\n${process.execPath}`,
    ].join('\n'),
  });
}

async function captureScreenImageOrNull() {
  try {
    const img = await takeScreenshot();
    if (process.env.YOSHI_DEBUG_SCREEN) {
      const dec = Buffer.from(img.data, 'base64').length;
      console.log('[Yoshi] Screenshot ok', img.mediaType, dec, 'bytes');
    }
    return img;
  } catch (err) {
    console.warn('[Yoshi] Screenshot:', err.message);
    return null;
  }
}

function n8nScreenshotPayload(screenImg) {
  if (!screenImg?.data) return {};
  const base = {
    screenshotImageBase64: screenImg.data,
    screenshotMediaType: screenImg.mediaType,
  };
  if (screenImg.mediaType === 'image/jpeg') base.screenshotJpegBase64 = screenImg.data;
  if (screenImg.mediaType === 'image/png') base.screenshotPngBase64 = screenImg.data;
  return base;
}

// ── State ────────────────────────────────────────────────────────────────────
let petWindow = null;
let settingsWindow = null;
let screenshotTimeout = null;
let companionTimeout = null;
let lastScreenshotAt = 0;
let commentInFlight = false;
let ttsLimitNotified = false;
let conversationHistory = loadPersistedChatHistory();
let resumeRecoveryTimer = null;
let displayMetricsTimer = null;

const COMPANION_LINES = [
  'Tiny hand wave check-in. How is your focus?',
  'Stretch break? Your shoulders look crunchy.',
  'I see effort. Keep going, hero.',
  'Water sip + one deep breath. Then we cook.',
];

// ── Pet window ───────────────────────────────────────────────────────────────
const WIN_W = 300, WIN_H = 360;

function clearScheduledTimers() {
  if (screenshotTimeout) {
    clearTimeout(screenshotTimeout);
    screenshotTimeout = null;
  }
  if (companionTimeout) {
    clearTimeout(companionTimeout);
    companionTimeout = null;
  }
}

/** Keep the pet window on a visible display (external monitor unplug, wake, etc.). */
function clampPetWindowToDisplay() {
  if (!petWindow || petWindow.isDestroyed()) return;
  const [wx, wy] = petWindow.getPosition();
  const [ww, wh] = petWindow.getSize();
  const cx = wx + Math.floor(ww / 2);
  const cy = wy + Math.floor(wh / 2);
  const display = screen.getDisplayNearestPoint({ x: cx, y: cy }) || screen.getPrimaryDisplay();
  const b = display.workArea || display.bounds;
  const nx = Math.max(b.x, Math.min(wx, b.x + b.width - ww));
  const ny = Math.max(b.y, Math.min(wy, b.y + b.height - wh));
  if (nx !== wx || ny !== wy) petWindow.setPosition(nx, ny);
}

/**
 * After sleep/wake, Electron overlays often need flags reapplied and the renderer reloaded.
 */
function recoverPetOverlayAfterWake(source = 'wake') {
  try {
    console.log('[Yoshi] Recover pet overlay (%s)', source);
    if (!petWindow || petWindow.isDestroyed()) {
      createPetWindow();
      clearScheduledTimers();
      setTimeout(scheduleNextComment, 4000);
      setTimeout(scheduleCompanionNudge, 4500);
      return;
    }

    clampPetWindowToDisplay();
    petWindow.setAlwaysOnTop(true, 'floating', 1);
    petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
    petWindow.setIgnoreMouseEvents(true, { forward: true });
    try {
      petWindow.show();
    } catch (_) {}

    const wc = petWindow.webContents;
    if (wc && !wc.isDestroyed()) {
      wc.reload();
    }

    lastScreenshotAt = 0;
    clearScheduledTimers();
    setTimeout(scheduleNextComment, 5000);
    setTimeout(scheduleCompanionNudge, 6000);
  } catch (e) {
    console.error('[Yoshi] recoverPetOverlayAfterWake:', e.message);
  }
}

function scheduleResumeRecovery() {
  if (resumeRecoveryTimer) clearTimeout(resumeRecoveryTimer);
  resumeRecoveryTimer = setTimeout(() => {
    resumeRecoveryTimer = null;
    recoverPetOverlayAfterWake('resume');
  }, 700);
}

function createPetWindow() {
  const primary = screen.getPrimaryDisplay().bounds;
  const defaultX = primary.x + primary.width  - WIN_W - 24;
  const defaultY = primary.y + primary.height - WIN_H - 24;

  const savedX = store.get('windowX');
  const savedY = store.get('windowY');
  const winX = savedX === -1 ? defaultX : savedX;
  const winY = savedY === -1 ? defaultY : savedY;

  petWindow = new BrowserWindow({
    x: winX, y: winY,
    width: WIN_W, height: WIN_H,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    resizable: false,
    movable: true,
    focusable: false,
    roundedCorners: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  petWindow.setIgnoreMouseEvents(true, { forward: true });
  petWindow.setAlwaysOnTop(true, 'floating', 1);
  petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  petWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  petWindow.webContents.on('unresponsive', () => {
    console.warn('[Yoshi] Pet renderer unresponsive; reloading soon');
    setTimeout(() => {
      if (!petWindow || petWindow.isDestroyed()) return;
      const wc = petWindow.webContents;
      if (!wc || wc.isDestroyed()) return;
      try {
        wc.reload();
      } catch (_) {}
    }, 2000);
  });

  petWindow.webContents.on('render-process-gone', (_evt, details) => {
    if (!details || details.reason === 'clean-exit') return;
    console.warn('[Yoshi] Pet render process gone:', details.reason);
    setTimeout(() => {
      if (!petWindow || petWindow.isDestroyed()) return;
      const wc = petWindow.webContents;
      if (!wc || wc.isDestroyed()) return;
      try {
        wc.reload();
      } catch (_) {}
    }, 400);
  });

  petWindow.on('moved', () => {
    if (!petWindow || petWindow.isDestroyed()) return;
    const [x, y] = petWindow.getPosition();
    store.set('windowX', x);
    store.set('windowY', y);
  });

  petWindow.on('closed', () => { petWindow = null; });
}

function applyAppearanceReset() {
  if (store.get('appearanceResetDone', false)) return;
  store.set('catStyle', 'classic');
  store.set('bubbleTheme', 'rpg');
  store.set('appearanceResetDone', true);
}

// ── Settings window ──────────────────────────────────────────────────────────
function createSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 440, height: 820,
    title: 'Yoshi Desktop Pet Settings',
    resizable: false, maximizable: false, minimizable: false, show: false,
    webPreferences: {
      nodeIntegration: false, contextIsolation: true,
      preload: path.join(__dirname, 'settings-preload.js'),
    },
  });
  if (app.dock) app.dock.show();
  settingsWindow.loadFile(path.join(__dirname, '../settings/settings.html'));
  settingsWindow.once('ready-to-show', () => settingsWindow.show());
  settingsWindow.on('closed', () => {
    settingsWindow = null;
    if (app.dock) app.dock.hide();
  });
}

// ── Screenshot + AI loop ─────────────────────────────────────────────────────
function localTimeContextForAI() {
  const d = new Date();
  const label = d.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const h = d.getHours();
  let note = '';
  if (h >= 0 && h < 5) note = ' Very late night — care-mode lines fit when natural.';
  else if (h >= 22) note = ' Late evening — ok to notice long sessions gently.';
  else if (h < 9) note = ' Early hours — easy tone.';
  return `Human's local time: ${label}.${note}`;
}

function aiContextOptions() {
  return { localTimeHint: localTimeContextForAI() };
}

async function generateComment() {
  if (commentInFlight) return;
  commentInFlight = true;
  const now = Date.now();
  if (now - lastScreenshotAt < 60_000) {
    commentInFlight = false;
    return;
  }
  lastScreenshotAt = now;

  const mode = getN8nMode();
  const n8nUrl = getN8nWebhookUrl();
  const apiKey = await getApiKey();
  const mood = store.get('mood', 'sassy');
  const customPersonality = store.get('customPersonality', '');

  const screenImg = await captureScreenImageOrNull();

  if (mode === 'off' || !isValidN8nWebhookUrl(n8nUrl)) {
    if (!apiKey) {
      sendToPet('show-comment', 'Add your MiniMax API key in Settings so I can chat!');
      commentInFlight = false;
      return;
    }
    try {
      const comment = await getAIComment(apiKey, mood, customPersonality, screenImg, aiContextOptions());
      sendToPet('show-comment', comment);
    } catch (err) {
      console.error('[Yoshi] AI error:', err.message);
      sendToPet('show-comment', 'Brain lag... zzz');
    }
    commentInFlight = false;
    return;
  }

  if (mode === 'events') {
    notifyN8nEventFireForget('ambient', {
      history: conversationHistory.slice(-8),
      ...n8nScreenshotPayload(screenImg),
    });
    if (!apiKey) {
      sendToPet('show-comment', 'Add your MiniMax API key in Settings so I can chat!');
      commentInFlight = false;
      return;
    }
    try {
      const comment = await getAIComment(apiKey, mood, customPersonality, screenImg, aiContextOptions());
      sendToPet('show-comment', comment);
    } catch (err) {
      console.error('[Yoshi] AI error:', err.message);
      sendToPet('show-comment', 'Brain lag... zzz');
    }
    commentInFlight = false;
    return;
  }

  try {
    const n8nSecret = await getN8nWebhookSecret();
    const { reply } = await postToN8n({
      webhookUrl: n8nUrl,
      secret: n8nSecret,
      body: {
        event: 'ambient',
        ...n8nContextPayload(),
        history: conversationHistory.slice(-8),
        ...n8nScreenshotPayload(screenImg),
      },
    });
    if (reply && reply.trim()) {
      sendToPet('show-comment', reply.trim());
      commentInFlight = false;
      return;
    }
    if (n8nFallbackToMiniMax() && apiKey) {
      const comment = await getAIComment(apiKey, mood, customPersonality, screenImg, aiContextOptions());
      sendToPet('show-comment', comment);
      commentInFlight = false;
      return;
    }
    sendToPet('show-comment', 'Zzz… n8n was quiet. Check your workflow or enable MiniMax fallback.');
  } catch (err) {
    console.error('[Yoshi] n8n/proxy ambient error:', err.message);
    if (n8nFallbackToMiniMax() && apiKey) {
      try {
        const comment = await getAIComment(apiKey, mood, customPersonality, screenImg, aiContextOptions());
        sendToPet('show-comment', comment);
      } catch (e2) {
        sendToPet('show-comment', 'Brain lag... zzz');
      }
    } else {
      sendToPet('show-comment', 'Brain lag... zzz');
    }
  }
  commentInFlight = false;
}

function scheduleNextComment() {
  if (screenshotTimeout) clearTimeout(screenshotTimeout);
  const freq = (store.get('commentFrequency') || 180) * 1000;
  const delay = freq * 0.5 + Math.random() * freq;
  screenshotTimeout = setTimeout(async () => {
    await generateComment();
    scheduleNextComment();
  }, delay);
}

function scheduleCompanionNudge() {
  if (companionTimeout) clearTimeout(companionTimeout);
  if (!store.get('playfulMode', true)) return;

  const minDelay = 12 * 60 * 1000;
  const maxDelay = 20 * 60 * 1000;
  const delay = minDelay + Math.random() * (maxDelay - minDelay);

  companionTimeout = setTimeout(() => {
    const line = COMPANION_LINES[Math.floor(Math.random() * COMPANION_LINES.length)];
    sendToPet('show-comment', line);
    if (Math.random() < 0.55) sendToPet('pet-event', 'trick');
    scheduleCompanionNudge();
  }, delay);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
function sendToPet(channel, data) {
  if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send(channel, data);
}

// ── IPC ──────────────────────────────────────────────────────────────────────
ipcMain.handle('get-settings', async (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  await loadSecretsIntoCache();
  const full = { ...store.store };
  const settingsPayload = {
    ...full,
    apiKey: '',
    n8nWebhookSecret: '',
    hasApiKey: !!(process.env.MINIMAX_API_KEY || secretState.apiKey),
    hasN8nWebhookSecret: !!(process.env.N8N_WEBHOOK_SECRET || secretState.n8nWebhookSecret),
  };
  if (settingsWindow && !settingsWindow.isDestroyed() && win === settingsWindow) {
    if (process.platform !== 'darwin') return settingsPayload;
    return {
      ...settingsPayload,
      screenRecordingHelp: {
        access: systemPreferences.getMediaAccessStatus('screen'),
        listAs: app.isPackaged ? 'Yoshi Desktop Pet' : 'Electron',
        settingsPaneName: 'Screen & System Audio Recording',
        execPath: process.execPath,
      },
    };
  }
  return storePayloadForPetRenderer();
});

ipcMain.handle('save-settings', async (_, settings) => {
  const allowed = [
    'commentFrequency', 'mood', 'catStyle', 'bubbleTheme', 'customPersonality',
    'playfulMode', 'soundsEnabled', 'startAtLogin', 'ttsEnabled',
    'n8nWebhookUrl', 'n8nFallbackToMiniMax',
  ];
  allowed.forEach(k => { if (settings[k] !== undefined) store.set(k, settings[k]); });
  if (typeof settings.apiKey === 'string' && settings.apiKey.trim()) {
    await setSecret(ACCOUNT_API_KEY, settings.apiKey.trim());
    secretState.apiKey = settings.apiKey.trim();
    secretState.loaded = true;
  } else if (settings.clearApiKey === true) {
    await setSecret(ACCOUNT_API_KEY, '');
    secretState.apiKey = '';
    secretState.loaded = true;
  }
  if (typeof settings.n8nWebhookSecret === 'string' && settings.n8nWebhookSecret.trim()) {
    await setSecret(ACCOUNT_N8N_SECRET, settings.n8nWebhookSecret.trim());
    secretState.n8nWebhookSecret = settings.n8nWebhookSecret.trim();
    secretState.loaded = true;
  } else if (settings.clearN8nWebhookSecret === true) {
    await setSecret(ACCOUNT_N8N_SECRET, '');
    secretState.n8nWebhookSecret = '';
    secretState.loaded = true;
  }
  if (settings.n8nMode !== undefined) {
    const m = settings.n8nMode;
    if (m === 'off' || m === 'events' || m === 'proxy') store.set('n8nMode', m);
  }
  if (settings.startAtLogin !== undefined)
    app.setLoginItemSettings({ openAtLogin: !!settings.startAtLogin });
  scheduleNextComment();
  scheduleCompanionNudge();
  sendToPet('settings-updated', storePayloadForPetRenderer());
  return { ok: true };
});

ipcMain.handle('open-url', (_, url) => {
  // Only allow safe https:// URLs — block file://, custom protocols, etc.
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return;
  shell.openExternal(url);
});

ipcMain.handle('open-screen-recording-settings', async () => {
  if (process.platform !== 'darwin') return { ok: false };
  await openScreenRecordingWithGuide();
  return { ok: true };
});

ipcMain.handle('copy-clipboard-text', (_, text) => {
  if (typeof text !== 'string') return { ok: false };
  clipboard.writeText(text);
  return { ok: true };
});

ipcMain.handle('get-chat-history', () => conversationHistory.slice(-30));

ipcMain.handle('set-tts-enabled', (_, enabled) => {
  store.set('ttsEnabled', !!enabled);
  if (enabled) ttsLimitNotified = false;
  sendToPet('settings-updated', storePayloadForPetRenderer());
  return { ok: true, ttsEnabled: store.get('ttsEnabled', true) };
});

ipcMain.handle('speak-pet-reply', async (_, rawText) => {
  if (store.get('ttsEnabled', true) === false) return null;
  const key = await getApiKey();
  if (!key) return null;
  const text = typeof rawText === 'string' ? rawText.trim() : '';
  if (!text) return null;
  try {
    const buf = await synthesizeMp3(key, text);
    if (!buf || !buf.length) return null;
    return buf.toString('base64');
  } catch (e) {
    const msg = e && e.message ? String(e.message) : String(e);
    console.warn('[Yoshi] TTS:', msg);
    if (/usage limit exceeded|insufficient balance|quota|not support|forbidden/i.test(msg)) {
      if (store.get('ttsEnabled', true) !== false) {
        store.set('ttsEnabled', false);
        sendToPet('settings-updated', storePayloadForPetRenderer());
      }
      if (!ttsLimitNotified) {
        ttsLimitNotified = true;
        sendToPet('show-comment', 'Voice quota is tapped out, so I switched to text-only for now.');
      }
    }
    return null;
  }
});

ipcMain.handle('pet-reply', async (_, userText) => {
  const text = typeof userText === 'string' ? userText.trim() : '';
  if (!text) return 'Say something and I will chirp back.';

  const mode = getN8nMode();
  const n8nUrl = getN8nWebhookUrl();
  const apiKey = await getApiKey();

  conversationHistory.push({ role: 'user', content: text });
  const screenImg = await captureScreenImageOrNull();

  const replyWithMiniMax = async () => {
    if (!apiKey) {
      conversationHistory.pop();
      return 'Add your MiniMax API key in Settings so I can chat!';
    }
    try {
      const reply = await getAIReply(
        apiKey,
        store.get('mood', 'sassy'),
        store.get('customPersonality', ''),
        conversationHistory.slice(-8),
        screenImg,
        aiContextOptions(),
      );
      conversationHistory.push({ role: 'assistant', content: reply });
      trimConversationHistory();
      persistChatHistory();
      return reply;
    } catch (err) {
      conversationHistory.pop();
      console.error('[Yoshi] Reply error:', err.message);
      return 'My tiny brain glitched. Try again in a sec.';
    }
  };

  if (mode === 'off' || !isValidN8nWebhookUrl(n8nUrl)) {
    return replyWithMiniMax();
  }

  if (mode === 'events') {
    notifyN8nEventFireForget('chat', {
      text,
      history: conversationHistory.slice(-8),
      ...n8nScreenshotPayload(screenImg),
    });
    return replyWithMiniMax();
  }

  try {
    const n8nSecret = await getN8nWebhookSecret();
    const { reply } = await postToN8n({
      webhookUrl: n8nUrl,
      secret: n8nSecret,
      body: {
        event: 'chat',
        text,
        ...n8nContextPayload(),
        history: conversationHistory.slice(-8),
        ...n8nScreenshotPayload(screenImg),
      },
    });
    if (reply && reply.trim()) {
      const r = reply.trim();
      conversationHistory.push({ role: 'assistant', content: r });
      trimConversationHistory();
      persistChatHistory();
      return r;
    }
    conversationHistory.pop();
    if (n8nFallbackToMiniMax() && apiKey) {
      conversationHistory.push({ role: 'user', content: text });
      return replyWithMiniMax();
    }
    return 'n8n returned no reply. Check Respond to Webhook or add a MiniMax key for fallback.';
  } catch (err) {
    console.error('[Yoshi] n8n proxy chat error:', err.message);
    conversationHistory.pop();
    if (n8nFallbackToMiniMax() && apiKey) {
      conversationHistory.push({ role: 'user', content: text });
      return replyWithMiniMax();
    }
    return 'Could not reach n8n. Check webhook URL or add MiniMax fallback.';
  }
});

// Per-pixel click-through
ipcMain.on('set-ignore-mouse-events', (event, ignore) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (win) win.setIgnoreMouseEvents(ignore, { forward: true });
});

ipcMain.on('set-focusable', (event, focusable) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  win.setFocusable(!!focusable);
  if (focusable) win.focus();
});

// Manual window drag from renderer
ipcMain.on('move-window', (event, dx, dy) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win || win.isDestroyed()) return;
  const [x, y] = win.getPosition();
  const nextX = Math.round(x + dx);
  const nextY = Math.round(y + dy);
  const display = screen.getDisplayNearestPoint({ x: nextX, y: nextY }) || screen.getPrimaryDisplay();
  const wa = display.workArea || display.bounds;
  const [ww, wh] = win.getSize();
  const clampedX = Math.max(wa.x, Math.min(nextX, wa.x + wa.width - ww));
  const clampedY = Math.max(wa.y, Math.min(nextY, wa.y + wa.height - wh));
  win.setPosition(clampedX, clampedY);
});

// Right-click context menu on Yoshi
ipcMain.on('show-context-menu', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;

  const soundsEnabled = store.get('soundsEnabled', true);
  const mood = store.get('mood', 'sassy');
  const catStyle = store.get('catStyle', 'classic');
  const bubbleTheme = store.get('bubbleTheme', 'pixel');
  const playfulMode = store.get('playfulMode', true);

  const moodItems = ['sassy', 'sweet', 'chaotic', 'sleepy'].map(m => ({
    label: { sassy: 'Sassy 😏', sweet: 'Sweet 🥰', chaotic: 'Chaotic 🌀', sleepy: 'Sleepy 😴' }[m],
    type: 'radio', checked: mood === m,
    click: () => { store.set('mood', m); sendToPet('settings-updated', storePayloadForPetRenderer()); },
  }));

  const styleItems = [
    { id: 'classic', label: 'Cute Yoshi Dino 🦕' },
    { id: 'cool',    label: 'Cool Dino 🧢' },
    { id: 'hearts',  label: 'Friendly Dino 💖' },
    { id: 'chaos',   label: 'Chaos Dino 🌪️' },
  ].map(s => ({
    label: s.label, type: 'radio', checked: catStyle === s.id,
    click: () => { store.set('catStyle', s.id); sendToPet('settings-updated', storePayloadForPetRenderer()); },
  }));

  const bubbleThemeItems = [
    { id: 'rpg', label: 'RPG Dark 🎮' },
    { id: 'pixel', label: 'Retro Pixel 🧩' },
    { id: 'neon', label: 'Cyber Neon ⚡' },
  ].map(theme => ({
    label: theme.label,
    type: 'radio',
    checked: bubbleTheme === theme.id,
    click: () => { store.set('bubbleTheme', theme.id); sendToPet('settings-updated', storePayloadForPetRenderer()); },
  }));

  const menuTpl = [
    { label: '🦕  Pet Yoshi',       click: () => sendToPet('pet-event', 'pet') },
    { label: '🏃  Zoom zoom!',      click: () => sendToPet('pet-event', 'zoom') },
    { label: '🎬  Do a trick',      click: () => sendToPet('pet-event', 'trick') },
    { type: 'separator' },
    { label: 'Dino Style',         submenu: styleItems },
    { label: 'Bubble Theme',       submenu: bubbleThemeItems },
    { label: "Personality",        submenu: moodItems },
    {
      label: '🎭  Playful tricks & nudges',
      type: 'checkbox',
      checked: playfulMode,
      click: (item) => {
        store.set('playfulMode', item.checked);
        sendToPet('settings-updated', storePayloadForPetRenderer());
        scheduleCompanionNudge();
      },
    },
    {
      label: soundsEnabled ? '🔊  Mute sounds' : '🔇  Unmute sounds',
      click: () => {
        const next = !store.get('soundsEnabled', true);
        store.set('soundsEnabled', next);
        sendToPet('pet-event', next ? 'sounds-on' : 'sounds-off');
      },
    },
    { type: 'separator' },
    { label: '⚙️  Settings',       click: createSettingsWindow },
    { label: '🦕  Wake Up Yoshi',  click: async () => { lastScreenshotAt = 0; await generateComment(); } },
  ];
  if (process.platform === 'darwin') {
    menuTpl.splice(-2, 0, {
      label: '🖥  Screen Recording settings…',
      click: () => { openScreenRecordingWithGuide().catch(() => {}); },
    });
  }
  const menu = Menu.buildFromTemplate(menuTpl);

  menu.popup({ window: win });
});

// ── App lifecycle ─────────────────────────────────────────────────────────────
app.whenReady().then(async () => {
  await migrateLegacySecretsFromStore();
  await loadSecretsIntoCache();
  applyAppearanceReset();
  ensureN8nClientId();
  createPetWindow();
  setupTray(store, {
    onWakeUp:         async () => { lastScreenshotAt = 0; await generateComment(); },
    onOpenSettings:   createSettingsWindow,
    onOpenScreenRecording: process.platform === 'darwin'
      ? () => { openScreenRecordingWithGuide().catch(() => {}); }
      : null,
    onFrequencyChange:(secs) => { store.set('commentFrequency', secs); scheduleNextComment(); },
    onMoodChange:     (mood) => { store.set('mood', mood); sendToPet('settings-updated', storePayloadForPetRenderer()); },
    onBubbleThemeChange: (theme) => { store.set('bubbleTheme', theme); sendToPet('settings-updated', storePayloadForPetRenderer()); },
    onTogglePlayful:  (enabled) => { store.set('playfulMode', enabled); scheduleCompanionNudge(); sendToPet('settings-updated', storePayloadForPetRenderer()); },
    onTrick:          () => sendToPet('pet-event', 'trick'),
    onRefreshOverlay: () => { recoverPetOverlayAfterWake('tray'); },
    onQuit:           () => app.quit(),
  });
  setTimeout(scheduleNextComment, 5000);
  setTimeout(scheduleCompanionNudge, 6000);
  notifyN8nEventFireForget('lifecycle', { detail: 'app_ready' }).catch(() => {});
  if (process.platform === 'darwin') {
    setTimeout(() => {
      takeScreenshot().catch(() => {});
    }, 2500);
  }

  powerMonitor.on('suspend', () => {
    console.log('[Yoshi] System suspend — clearing AI timers');
    clearScheduledTimers();
  });

  powerMonitor.on('resume', () => {
    console.log('[Yoshi] System resume');
    scheduleResumeRecovery();
  });

  if (process.platform === 'darwin') {
    powerMonitor.on('lock-screen', () => {
      console.log('[Yoshi] Screen locked — clearing timers');
      clearScheduledTimers();
    });
    powerMonitor.on('unlock-screen', () => {
      scheduleResumeRecovery();
    });
  }

  screen.on('display-metrics-changed', () => {
    if (displayMetricsTimer) clearTimeout(displayMetricsTimer);
    displayMetricsTimer = setTimeout(() => {
      displayMetricsTimer = null;
      clampPetWindowToDisplay();
    }, 400);
  });

});

app.on('window-all-closed', () => { /* keep running as tray app */ });
app.on('before-quit', () => {
  if (resumeRecoveryTimer) clearTimeout(resumeRecoveryTimer);
  if (displayMetricsTimer) clearTimeout(displayMetricsTimer);
  clearScheduledTimers();
});
