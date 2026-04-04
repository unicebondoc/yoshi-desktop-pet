'use strict';

const DEFAULT_TIMEOUT_MS = 30_000;

function isValidN8nWebhookUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * POST JSON to n8n Webhook; expects Respond to Webhook JSON body.
 * @param {object} opts
 * @param {string} opts.webhookUrl - https URL only
 * @param {string} [opts.secret] - sent as Authorization: Bearer <secret>
 * @param {object} opts.body - JSON payload
 * @param {number} [opts.timeoutMs]
 * @returns {Promise<{ reply?: string, tasks?: unknown[], error?: string }>}
 */
async function postToN8n({ webhookUrl, secret, body, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  if (!isValidN8nWebhookUrl(webhookUrl)) {
    throw new Error('Invalid n8n webhook URL (https required)');
  }

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), timeoutMs);

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const trimmedSecret = typeof secret === 'string' ? secret.trim() : '';
  if (trimmedSecret) headers.Authorization = `Bearer ${trimmedSecret}`;

  try {
    const res = await fetch(webhookUrl.trim(), {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let data = {};
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        if (!res.ok) throw new Error(`n8n returned ${res.status}`);
        throw new Error('n8n response was not JSON');
      }
    }

    if (!res.ok) {
      const msg = (data && data.error) || text || `HTTP ${res.status}`;
      throw new Error(typeof msg === 'string' ? msg : `HTTP ${res.status}`);
    }

    return {
      reply: typeof data.reply === 'string' ? data.reply : undefined,
      tasks: Array.isArray(data.tasks) ? data.tasks : undefined,
      error: typeof data.error === 'string' ? data.error : undefined,
    };
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('n8n webhook timed out');
    throw err;
  } finally {
    clearTimeout(t);
  }
}

module.exports = { postToN8n, isValidN8nWebhookUrl, DEFAULT_TIMEOUT_MS };
