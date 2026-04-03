'use strict';

/**
 * Pure Node.js PNG generator — no external dependencies.
 * Creates a tiny dino-face tray icon using built-in zlib.
 */

const zlib = require('zlib');

// ── CRC32 ────────────────────────────────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c;
  }
  return t;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ── PNG chunk builder ────────────────────────────────────────────────────────
function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const d = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const len = Buffer.allocUnsafe(4); len.writeUInt32BE(d.length, 0);
  const crcVal = Buffer.allocUnsafe(4); crcVal.writeUInt32BE(crc32(Buffer.concat([t, d])), 0);
  return Buffer.concat([len, t, d, crcVal]);
}

// ── Encode RGBA pixels → PNG Buffer ─────────────────────────────────────────
function encodePNG(w, h, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

  // Prepend filter-type byte (0 = None) to each scanline
  const rowBytes = w * 4;
  const raw = Buffer.allocUnsafe(h * (rowBytes + 1));
  for (let y = 0; y < h; y++) {
    raw[y * (rowBytes + 1)] = 0;
    rgba.copy(raw, y * (rowBytes + 1) + 1, y * rowBytes, (y + 1) * rowBytes);
  }

  const compressed = zlib.deflateSync(raw);

  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', compressed), pngChunk('IEND', Buffer.alloc(0))]);
}

// ── Drawing helpers ──────────────────────────────────────────────────────────
function makePixels(w, h) {
  return Buffer.alloc(w * h * 4, 0); // all transparent
}

function setPixel(buf, w, x, y, r, g, b, a = 255) {
  if (x < 0 || x >= w || y < 0 || y >= Math.ceil(buf.length / w / 4)) return;
  const i = (y * w + x) * 4;
  buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
}

function fillCircle(buf, w, cx, cy, radius, r, g, b) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy <= radius * radius) {
        setPixel(buf, w, cx + dx, cy + dy, r, g, b);
      }
    }
  }
}

function fillTriangle(buf, w, x1, y1, x2, y2, x3, y3, r, g, b) {
  const minY = Math.max(0, Math.floor(Math.min(y1, y2, y3)));
  const maxY = Math.ceil(Math.max(y1, y2, y3));
  for (let y = minY; y <= maxY; y++) {
    const xs = [];
    [[x1, y1, x2, y2], [x2, y2, x3, y3], [x3, y3, x1, y1]].forEach(([ax, ay, bx, by]) => {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(ax + (y - ay) * (bx - ax) / (by - ay));
      }
    });
    if (xs.length >= 2) {
      const xMin = Math.floor(Math.min(...xs));
      const xMax = Math.ceil(Math.max(...xs));
      for (let x = xMin; x <= xMax; x++) setPixel(buf, w, x, y, r, g, b);
    }
  }
}

// ── Dino icon ────────────────────────────────────────────────────────────────
function generateDinoIconBuffer(size = 22) {
  const W = size, H = size;
  const buf = makePixels(W, H);
  const sp = (x, y, r, g, b, a) => setPixel(buf, W, x, y, r, g, b, a);

  const bodyCx = Math.round(W * 0.47);
  const bodyCy = Math.round(H * 0.58);
  const bodyR = Math.round(W * 0.30);
  const headCx = Math.round(W * 0.60);
  const headCy = Math.round(H * 0.39);
  const headR = Math.round(W * 0.22);

  // Tail and spikes
  fillTriangle(buf, W, bodyCx - bodyR + 1, bodyCy, 1, bodyCy - 2, bodyCx - bodyR + 4, bodyCy + 3, 79, 184, 61);
  fillTriangle(buf, W, headCx - 1, headCy - headR, headCx + 1, headCy - headR - 4, headCx + 3, headCy - headR + 1, 140, 224, 90);
  fillTriangle(buf, W, headCx + 3, headCy - headR + 1, headCx + 5, headCy - headR - 3, headCx + 7, headCy - headR + 2, 140, 224, 90);

  // Body + head
  fillCircle(buf, W, bodyCx, bodyCy, bodyR, 79, 184, 61);
  fillCircle(buf, W, headCx, headCy, headR, 92, 202, 70);
  fillCircle(buf, W, bodyCx + 1, bodyCy + 2, Math.max(2, Math.round(bodyR * 0.45)), 170, 240, 115);

  // Tiny hands and feet
  sp(bodyCx + bodyR - 1, bodyCy - 1, 79, 184, 61);
  sp(bodyCx + bodyR, bodyCy, 79, 184, 61);
  sp(bodyCx + bodyR - 1, bodyCy + 1, 79, 184, 61);
  sp(bodyCx - 1, bodyCy + bodyR + 1, 220, 150, 75);
  sp(bodyCx + 3, bodyCy + bodyR + 1, 220, 150, 75);

  // Face
  sp(headCx + 1, headCy - 1, 255, 255, 255);
  sp(headCx + 2, headCy - 1, 10, 10, 20);
  sp(headCx + 2, headCy + 1, 10, 10, 20);
  sp(headCx + 1, headCy + 1, 245, 100, 130);

  return encodePNG(W, H, buf);
}

module.exports = { generateDinoIconBuffer };
