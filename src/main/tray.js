'use strict';

const { Tray, Menu, nativeImage, app } = require('electron');
const { generateDinoIconBuffer } = require('./icon-generator');

let tray = null;

function buildIcon() {
  try {
    const buf = generateDinoIconBuffer(22);
    const img = nativeImage.createFromBuffer(buf);
    if (!img.isEmpty()) return img;
  } catch (e) {
    console.warn('[Yoshi] Icon generation failed, using fallback:', e.message);
  }
  // 1×1 transparent PNG fallback
  return nativeImage.createFromDataURL(
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  );
}

function setupTray(store, {
  onWakeUp,
  onOpenSettings,
  onOpenScreenRecording,
  onFrequencyChange,
  onMoodChange,
  onBubbleThemeChange,
  onTogglePlayful,
  onTrick,
  onRefreshOverlay,
  onQuit,
}) {
  tray = new Tray(buildIcon());
  tray.setToolTip('Yoshi');

  function buildMenu() {
    const freq = store.get('commentFrequency', 180);
    const mood = store.get('mood', 'sassy');
    const bubbleTheme = store.get('bubbleTheme', 'pixel');
    const playfulMode = store.get('playfulMode', true);
    const startAtLogin = store.get('startAtLogin', false);

    return Menu.buildFromTemplate([
      { label: '🦕  Wake Up Yoshi', click: onWakeUp },
      { label: '🎬  Do a Trick', click: onTrick },
      { type: 'separator' },
      {
        label: 'Comment Frequency',
        submenu: [
          { label: '2 minutes',  type: 'radio', checked: freq === 120, click: () => onFrequencyChange(120) },
          { label: '3 minutes',  type: 'radio', checked: freq === 180, click: () => onFrequencyChange(180) },
          { label: '5 minutes',  type: 'radio', checked: freq === 300, click: () => onFrequencyChange(300) },
          { label: '10 minutes', type: 'radio', checked: freq === 600, click: () => onFrequencyChange(600) },
        ],
      },
      {
        label: "Yoshi's Personality",
        submenu: [
          { label: 'Sassy 😏',   type: 'radio', checked: mood === 'sassy',   click: () => onMoodChange('sassy') },
          { label: 'Sweet 🥰',   type: 'radio', checked: mood === 'sweet',   click: () => onMoodChange('sweet') },
          { label: 'Chaotic 🌀', type: 'radio', checked: mood === 'chaotic', click: () => onMoodChange('chaotic') },
          { label: 'Sleepy 😴',  type: 'radio', checked: mood === 'sleepy',  click: () => onMoodChange('sleepy') },
        ],
      },
      {
        label: 'Bubble Theme',
        submenu: [
          { label: 'RPG Dark 🎮', type: 'radio', checked: bubbleTheme === 'rpg', click: () => onBubbleThemeChange('rpg') },
          { label: 'Retro Pixel 🧩', type: 'radio', checked: bubbleTheme === 'pixel', click: () => onBubbleThemeChange('pixel') },
          { label: 'Cyber Neon ⚡', type: 'radio', checked: bubbleTheme === 'neon', click: () => onBubbleThemeChange('neon') },
        ],
      },
      { type: 'separator' },
      {
        label: 'Playful tricks & nudges',
        type: 'checkbox',
        checked: playfulMode,
        click: (item) => {
          onTogglePlayful(item.checked);
          tray.setContextMenu(buildMenu());
        },
      },
      { type: 'separator' },
      ...(onRefreshOverlay
        ? [{ label: '🔄  Refresh window (if frozen)', click: onRefreshOverlay }]
        : []),
      ...(onOpenScreenRecording
        ? [{ label: '🖥  Screen Recording settings…', click: onOpenScreenRecording }]
        : []),
      { label: '⚙️  Settings', click: onOpenSettings },
      {
        label: 'Start at Login',
        type: 'checkbox',
        checked: startAtLogin,
        click: (item) => {
          store.set('startAtLogin', item.checked);
          app.setLoginItemSettings({ openAtLogin: item.checked });
          tray.setContextMenu(buildMenu());
        },
      },
      { type: 'separator' },
      { label: 'Quit Yoshi', click: onQuit },
    ]);
  }

  tray.setContextMenu(buildMenu());
  // Rebuild on click so radio states stay current
  tray.on('click', () => tray.setContextMenu(buildMenu()));
  tray.on('right-click', () => tray.setContextMenu(buildMenu()));

  return tray;
}

module.exports = { setupTray };
