'use strict';

const { desktopCapturer, screen } = require('electron');

/**
 * Captures the primary display and returns a JPEG base64 string.
 * Throws if capture fails.
 */
async function takeScreenshot() {
  const primary = screen.getPrimaryDisplay();
  const { width, height } = primary.bounds;

  // Half-resolution is plenty for AI vision analysis
  const thumbW = Math.round(width / 2);
  const thumbH = Math.round(height / 2);

  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: thumbW, height: thumbH },
  });

  if (!sources || sources.length === 0) {
    throw new Error('No screen sources available — screen recording permission may be denied.');
  }

  // Prefer the primary display source
  const source =
    sources.find(s => s.display_id === String(primary.id)) || sources[0];

  const thumbnail = source.thumbnail;
  if (!thumbnail || thumbnail.isEmpty()) {
    throw new Error('Thumbnail was empty.');
  }

  const jpeg = thumbnail.toJPEG(75);
  const b64 = jpeg.toString('base64');

  // Null out references to help GC
  source.thumbnail = null;

  return b64;
}

module.exports = { takeScreenshot };
