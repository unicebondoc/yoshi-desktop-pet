'use strict';

const { execFile } = require('child_process');

/**
 * Opens macOS System Settings to Screen Recording.
 * Pane is named "Screen & System Audio Recording" on macOS 14+ (see bvanpeski/SystemPreferences).
 */
function openScreenRecordingSystemSettings() {
  if (process.platform !== 'darwin') return;
  const urls = [
    'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
    'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenRecording',
    'x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension',
  ];
  const tryAt = (idx) => {
    if (idx >= urls.length) return;
    execFile('open', [urls[idx]], (err) => {
      if (err && idx + 1 < urls.length) tryAt(idx + 1);
    });
  };
  tryAt(0);
}

module.exports = { openScreenRecordingSystemSettings };
