document.addEventListener('DOMContentLoaded', async () => {
  const apiKeyInput = document.getElementById('api-key');
  const toggleBtn   = document.getElementById('toggle-key');
  const moodSel     = document.getElementById('mood');
  const bubbleThemeSel = document.getElementById('bubble-theme');
  const customPersonalityInput = document.getElementById('custom-personality');
  const soundsChk   = document.getElementById('sounds');
  const ttsChk      = document.getElementById('tts-enabled');
  const playfulChk  = document.getElementById('playful-mode');
  const startLoginChk = document.getElementById('start-login');
  const n8nModeSel = document.getElementById('n8n-mode');
  const n8nWebhookUrlInput = document.getElementById('n8n-webhook-url');
  const n8nSecretInput = document.getElementById('n8n-secret');
  const n8nFallbackChk = document.getElementById('n8n-fallback');
  const toggleN8nSecret = document.getElementById('toggle-n8n-secret');
  const saveBtn     = document.getElementById('save-btn');
  const resetBtn    = document.getElementById('reset-btn');
  const statusEl    = document.getElementById('status');
  const consoleLink = document.getElementById('console-link');

  let settings = {};
  try { settings = await window.tyche.getSettings(); } catch (_) {}

  let hasApiKey = !!settings.hasApiKey;
  let hasN8nSecret = !!settings.hasN8nWebhookSecret;
  let clearApiKeyRequested = false;
  let clearN8nSecretRequested = false;

  apiKeyInput.value = '';
  if (hasApiKey) apiKeyInput.placeholder = 'Stored securely in system keychain';

  const freqVal   = String(settings.commentFrequency || 180);
  const freqRadio = document.querySelector(`input[name="freq"][value="${freqVal}"]`);
  (freqRadio || document.querySelector('input[name="freq"][value="180"]')).checked = true;

  moodSel.value   = settings.mood || 'sassy';
  bubbleThemeSel.value = settings.bubbleTheme || 'rpg';
  customPersonalityInput.value = settings.customPersonality || '';
  soundsChk.checked = settings.soundsEnabled !== false;
  if (ttsChk) ttsChk.checked = settings.ttsEnabled !== false;
  playfulChk.checked = settings.playfulMode !== false;
  startLoginChk.checked = !!settings.startAtLogin;

  n8nModeSel.value = settings.n8nMode || 'off';
  n8nWebhookUrlInput.value = settings.n8nWebhookUrl || '';
  n8nSecretInput.value = '';
  if (hasN8nSecret) n8nSecretInput.placeholder = 'Stored securely in system keychain';
  n8nFallbackChk.checked = settings.n8nFallbackToMiniMax !== false;

  const srLabel = document.getElementById('screen-recording-label');
  const srPanel = document.getElementById('screen-recording-panel');
  const srStatus = document.getElementById('screen-recording-status');
  const srWhich = document.getElementById('screen-recording-which-app');
  const srBtn = document.getElementById('open-screen-recording-btn');
  if (settings.screenRecordingHelp) {
    srLabel.style.display = 'block';
    srPanel.style.display = 'block';
    const a = settings.screenRecordingHelp.access || 'unknown';
    srStatus.textContent = `Screen capture access: ${a}.`;
    const paneEl = document.getElementById('screen-recording-pane-name');
    if (paneEl) {
      paneEl.textContent = `Look for: “${settings.screenRecordingHelp.settingsPaneName || 'Screen Recording'}” in Privacy & Security`;
    }
    srWhich.textContent = `Toggle ON for “${settings.screenRecordingHelp.listAs}”. (npm start = Electron, not “Yoshi”.)`;
    const execPre = document.getElementById('screen-recording-exec');
    if (execPre) execPre.textContent = settings.screenRecordingHelp.execPath || '';
    document.getElementById('copy-exec-btn').addEventListener('click', async () => {
      const p = settings.screenRecordingHelp.execPath || '';
      if (!p || !window.tyche.copyClipboardText) return;
      try {
        await window.tyche.copyClipboardText(p);
        showStatus('✓ Path copied', 'success');
      } catch (_) {}
    });
    srBtn.addEventListener('click', async () => {
      try {
        await window.tyche.openScreenRecordingSettings();
      } catch (_) {}
    });
  }

  toggleBtn.addEventListener('click', () => {
    apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
    toggleBtn.textContent = apiKeyInput.type === 'password' ? '👁' : '🙈';
  });

  consoleLink.addEventListener('click', () => {
    window.tyche.openURL('https://platform.minimax.io');
  });

  toggleN8nSecret.addEventListener('click', () => {
    n8nSecretInput.type = n8nSecretInput.type === 'password' ? 'text' : 'password';
    toggleN8nSecret.textContent = n8nSecretInput.type === 'password' ? '👁' : '🙈';
  });

  saveBtn.addEventListener('click', async () => {
    const apiKey           = apiKeyInput.value.trim();
    const checkedFreq      = document.querySelector('input[name="freq"]:checked');
    const commentFrequency = checkedFreq ? parseInt(checkedFreq.value, 10) : 180;
    const mood             = moodSel.value;
    const bubbleTheme      = bubbleThemeSel.value;
    const customPersonality = customPersonalityInput.value.trim();
    const soundsEnabled    = soundsChk.checked;
    const ttsEnabled       = ttsChk ? ttsChk.checked : true;
    const playfulMode      = playfulChk.checked;
    const startAtLogin     = startLoginChk.checked;
    const n8nMode          = n8nModeSel.value;
    const n8nWebhookUrl    = n8nWebhookUrlInput.value.trim();
    const n8nWebhookSecret = n8nSecretInput.value.trim();
    const n8nFallbackToMiniMax = n8nFallbackChk.checked;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    try {
      const payload = {
        commentFrequency, mood, bubbleTheme,
        customPersonality, soundsEnabled, ttsEnabled, playfulMode, startAtLogin,
        n8nMode, n8nWebhookUrl, n8nFallbackToMiniMax,
      };
      if (apiKey) payload.apiKey = apiKey;
      if (n8nWebhookSecret) payload.n8nWebhookSecret = n8nWebhookSecret;
      if (clearApiKeyRequested) payload.clearApiKey = true;
      if (clearN8nSecretRequested) payload.clearN8nWebhookSecret = true;
      const result = await window.tyche.saveSettings(payload);
      if (apiKey) {
        hasApiKey = true;
        apiKeyInput.value = '';
        apiKeyInput.placeholder = 'Stored securely in system keychain';
      }
      if (n8nWebhookSecret) {
        hasN8nSecret = true;
        n8nSecretInput.value = '';
        n8nSecretInput.placeholder = 'Stored securely in system keychain';
      }
      if (clearApiKeyRequested) {
        hasApiKey = false;
        apiKeyInput.placeholder = 'sk-...';
      }
      if (clearN8nSecretRequested) {
        hasN8nSecret = false;
        n8nSecretInput.placeholder = 'Bearer token if your workflow checks it';
      }
      clearApiKeyRequested = false;
      clearN8nSecretRequested = false;
      showStatus(result.ok ? '✓ Settings saved!' : '✗ Failed to save.', result.ok ? 'success' : 'error');
    } catch (e) {
      showStatus('✗ ' + e.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Settings';
    }
  });

  resetBtn.addEventListener('click', async () => {
    if (!confirm('Reset all settings to defaults?')) return;
    apiKeyInput.value = '';
    moodSel.value = 'sassy';
    bubbleThemeSel.value = 'rpg';
    customPersonalityInput.value = '';
    soundsChk.checked = true;
    if (ttsChk) ttsChk.checked = true;
    playfulChk.checked = true;
    startLoginChk.checked = false;
    n8nModeSel.value = 'off';
    n8nWebhookUrlInput.value = '';
    n8nSecretInput.value = '';
    clearApiKeyRequested = hasApiKey;
    clearN8nSecretRequested = hasN8nSecret;
    n8nFallbackChk.checked = true;
    const radio180 = document.querySelector('input[name="freq"][value="180"]');
    if (radio180) radio180.checked = true;
    showStatus('Defaults restored — click Save to apply.', 'success');
  });

  function showStatus(msg, type) {
    statusEl.textContent = msg;
    statusEl.className = type;
    setTimeout(() => { statusEl.className = 'hidden'; }, 3500);
  }
});
