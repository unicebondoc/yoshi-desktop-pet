document.addEventListener('DOMContentLoaded', async () => {
  const apiKeyInput = document.getElementById('api-key');
  const toggleBtn   = document.getElementById('toggle-key');
  const moodSel     = document.getElementById('mood');
  const bubbleThemeSel = document.getElementById('bubble-theme');
  const customPersonalityInput = document.getElementById('custom-personality');
  const soundsChk   = document.getElementById('sounds');
  const playfulChk  = document.getElementById('playful-mode');
  const startLoginChk = document.getElementById('start-login');
  const saveBtn     = document.getElementById('save-btn');
  const resetBtn    = document.getElementById('reset-btn');
  const statusEl    = document.getElementById('status');
  const consoleLink = document.getElementById('console-link');

  let settings = {};
  try { settings = await window.tyche.getSettings(); } catch (_) {}

  apiKeyInput.value = settings.apiKey || '';

  const freqVal   = String(settings.commentFrequency || 180);
  const freqRadio = document.querySelector(`input[name="freq"][value="${freqVal}"]`);
  (freqRadio || document.querySelector('input[name="freq"][value="180"]')).checked = true;

  moodSel.value   = settings.mood || 'sassy';
  bubbleThemeSel.value = settings.bubbleTheme || 'rpg';
  customPersonalityInput.value = settings.customPersonality || '';
  soundsChk.checked = settings.soundsEnabled !== false;
  playfulChk.checked = settings.playfulMode !== false;
  startLoginChk.checked = !!settings.startAtLogin;

  toggleBtn.addEventListener('click', () => {
    apiKeyInput.type = apiKeyInput.type === 'password' ? 'text' : 'password';
    toggleBtn.textContent = apiKeyInput.type === 'password' ? '👁' : '🙈';
  });

  consoleLink.addEventListener('click', () => {
    window.tyche.openURL('https://platform.minimax.io');
  });

  saveBtn.addEventListener('click', async () => {
    const apiKey           = apiKeyInput.value.trim();
    const checkedFreq      = document.querySelector('input[name="freq"]:checked');
    const commentFrequency = checkedFreq ? parseInt(checkedFreq.value, 10) : 180;
    const mood             = moodSel.value;
    const bubbleTheme      = bubbleThemeSel.value;
    const customPersonality = customPersonalityInput.value.trim();
    const soundsEnabled    = soundsChk.checked;
    const playfulMode      = playfulChk.checked;
    const startAtLogin     = startLoginChk.checked;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    try {
      const result = await window.tyche.saveSettings({
        apiKey, commentFrequency, mood, bubbleTheme,
        customPersonality, soundsEnabled, playfulMode, startAtLogin,
      });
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
    playfulChk.checked = true;
    startLoginChk.checked = false;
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
