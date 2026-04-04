'use strict';

const T2A_URL = 'https://api.minimax.io/v1/t2a_v2';
const DEFAULT_MODEL = 'speech-2.8-hd';
/** Young, bright English voice — fits a small dino better than narrator. */
const DEFAULT_VOICE = 'English_radiant_girl';
const DEFAULT_SPEED = 1.02;
/** Slightly higher pitch reads as cuter; API range is [-12, 12]. */
const DEFAULT_PITCH = 3;

/**
 * Synchronous T2A: returns raw MP3 bytes from MiniMax (hex in JSON response).
 * Uses the same API key as chat. Plan must include speech (e.g. Token Plus).
 */
async function synthesizeMp3(apiKey, text, opts = {}) {
  const trimmed = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 900);
  if (!trimmed) return null;

  const model = opts.model || DEFAULT_MODEL;
  const voiceId = opts.voiceId || DEFAULT_VOICE;
  const speed = typeof opts.speed === 'number' ? opts.speed : DEFAULT_SPEED;
  const pitch = typeof opts.pitch === 'number' ? opts.pitch : DEFAULT_PITCH;
  const emotion = typeof opts.emotion === 'string' ? opts.emotion : 'happy';

  const voiceSetting = {
    voice_id: voiceId,
    speed,
    vol: typeof opts.vol === 'number' ? opts.vol : 1,
    pitch,
    emotion,
  };

  const res = await fetch(T2A_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      text: trimmed,
      stream: false,
      language_boost: 'auto',
      output_format: 'hex',
      voice_setting: voiceSetting,
      audio_setting: {
        sample_rate: 32000,
        bitrate: 128000,
        format: 'mp3',
        channel: 1,
      },
    }),
  });

  const json = await res.json().catch(() => ({}));
  const code = json.base_resp?.status_code;
  if (code !== 0 && code !== undefined) {
    throw new Error(json.base_resp?.status_msg || `TTS status ${code}`);
  }
  const hex = json.data?.audio;
  if (!hex || typeof hex !== 'string') {
    throw new Error('TTS response missing audio');
  }
  return Buffer.from(hex, 'hex');
}

module.exports = {
  synthesizeMp3,
  DEFAULT_MODEL,
  DEFAULT_VOICE,
  DEFAULT_SPEED,
  DEFAULT_PITCH,
};
