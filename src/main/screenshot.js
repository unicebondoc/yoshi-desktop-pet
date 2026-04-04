'use strict';

const { desktopCapturer, screen } = require('electron');

/** @typedef {{ data: string, mediaType: 'image/jpeg'|'image/png' }} ScreenImagePayload */

const MIN_EDGE = 320;
const MAX_LONG_EDGE = 1920;

/**
 * Logical size × scaleFactor, clamped so thumbnails are not huge/tiny (Electron is picky on macOS).
 */
function thumbnailSizeForDisplay(display) {
  const w = display.size?.width ?? display.bounds.width;
  const h = display.size?.height ?? display.bounds.height;
  const scale = display.scaleFactor || 1;
  let tw = Math.round(w * scale);
  let th = Math.round(h * scale);
  const long = Math.max(tw, th);
  if (long > MAX_LONG_EDGE) {
    const r = MAX_LONG_EDGE / long;
    tw = Math.max(MIN_EDGE, Math.round(tw * r));
    th = Math.max(MIN_EDGE, Math.round(th * r));
  }
  tw = Math.max(MIN_EDGE, tw);
  th = Math.max(MIN_EDGE, th);
  return { width: tw, height: th };
}

function pickScreenSource(sources, primaryId) {
  if (sources.length === 1) {
    const s = sources[0];
    const im = s.thumbnail;
    if (im && !im.isEmpty()) {
      const { width, height } = im.getSize();
      if (width >= 2 && height >= 2) return s;
    }
  }

  const pid = String(primaryId);
  const ordered = [];
  const seen = new Set();

  const add = (list) => {
    for (const s of list) {
      if (!s?.id || seen.has(s.id)) continue;
      seen.add(s.id);
      ordered.push(s);
    }
  };

  add(sources.filter(s => s.display_id && String(s.display_id) === pid));
  add(sources.filter(s => /^entire screen$/i.test(String(s.name || '').trim())));
  // Electron names screens "Screen 1", "Screen 2", … (see DesktopCapturerSource docs).
  add(sources.filter(s => /^screen\s+/i.test(String(s.name || '').trim())));
  add(sources);

  for (const s of ordered) {
    const im = s.thumbnail;
    if (!im || im.isEmpty()) continue;
    const { width, height } = im.getSize();
    if (width >= 2 && height >= 2) return s;
  }
  // Last resort: any screen source with a non-empty bitmap (display_id can mismatch on some macOS builds).
  for (const s of sources) {
    const im = s?.thumbnail;
    if (!im || im.isEmpty()) continue;
    const { width, height } = im.getSize();
    if (width >= 2 && height >= 2) return s;
  }
  return null;
}

/**
 * Prefer JPEG (smaller); fall back to PNG if JPEG is suspiciously small (blank/black frames).
 */
function encodeThumbnail(nativeImg) {
  const jpegBuf = nativeImg.toJPEG(82);
  // Prefer JPEG for API size; accept smaller buffers — valid dark/minimal UIs compress tiny.
  if (jpegBuf && jpegBuf.length >= 500) {
    return { data: jpegBuf.toString('base64'), mediaType: /** @type {const} */ ('image/jpeg') };
  }
  const pngBuf = nativeImg.toPNG();
  if (pngBuf && pngBuf.length >= 300) {
    return { data: pngBuf.toString('base64'), mediaType: /** @type {const} */ ('image/png') };
  }
  if (jpegBuf && jpegBuf.length >= 200) {
    return { data: jpegBuf.toString('base64'), mediaType: 'image/jpeg' };
  }
  if (pngBuf && pngBuf.length >= 120) {
    return { data: pngBuf.toString('base64'), mediaType: 'image/png' };
  }
  return null;
}

/**
 * @returns {Promise<ScreenImagePayload>}
 */
async function takeScreenshot() {
  const primary = screen.getPrimaryDisplay();
  const primaryId = primary.id;

  // Prefer modest sizes first: macOS often returns empty thumbs for very large requested sizes.
  const sizeAttempts = [
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
    thumbnailSizeForDisplay(primary),
    { width: 1680, height: 1050 },
    { width: 960, height: 540 },
    { width: 800, height: 600 },
    { width: 640, height: 480 },
    { width: MIN_EDGE, height: MIN_EDGE },
  ];

  const triedSizes = new Set();
  let lastDiag = '';

  for (const thumbSize of sizeAttempts) {
    const key = `${thumbSize.width}x${thumbSize.height}`;
    if (triedSizes.has(key)) continue;
    triedSizes.add(key);

    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: thumbSize,
      fetchWindowIcons: false,
    });

    if (!sources?.length) {
      lastDiag = 'desktopCapturer returned no screen sources';
      continue;
    }

    const source = pickScreenSource(sources, primaryId);
    if (!source) {
      lastDiag = sources
        .map(s => `${s.name}|did=${s.display_id}|empty=${!s.thumbnail || s.thumbnail.isEmpty()}`)
        .join('; ');
      continue;
    }

    const encoded = encodeThumbnail(source.thumbnail);
    if (encoded) return encoded;

    lastDiag = 'thumbnail encode failed (too small)';
  }

  // Last resort: Chromium default thumbnail size (~150×150); often works when large sizes are empty (macOS).
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      fetchWindowIcons: false,
    });
    if (sources?.length) {
      const source = pickScreenSource(sources, primaryId);
      if (source) {
        const encoded = encodeThumbnail(source.thumbnail);
        if (encoded) return encoded;
      }
      lastDiag = sources
        .map(s => `${s.name}|did=${s.display_id}|empty=${!s.thumbnail || s.thumbnail.isEmpty()}`)
        .join('; ');
    }
  } catch (e) {
    lastDiag = e.message || String(e);
  }

  throw new Error(lastDiag || 'Screen capture failed — check Screen Recording for Electron/Yoshi and restart the app.');
}

module.exports = { takeScreenshot };
