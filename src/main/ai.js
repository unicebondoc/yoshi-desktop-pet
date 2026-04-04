'use strict';

const fs = require('fs');
const path = require('path');
const Anthropic = require('@anthropic-ai/sdk');

const MINIMAX_BASE_URL = 'https://api.minimax.io/anthropic';
/** Native chat API — multimodal (`image_url` + text). Anthropic-compat layer is text-only. */
const MINIMAX_CHAT_V2_URL = 'https://api.minimax.io/v1/text/chatcompletion_v2';
const MINIMAX_MODEL = 'MiniMax-M2.7';
let _lastWorkingVisionModel = null;
/**
 * Models to try for screenshot grounding on chatcompletion_v2 (first success wins).
 * Token Plan docs expose M2.x family broadly; Text-01 / VL-01 may be unavailable per account.
 */
function visionModelCandidates() {
  const fromEnv = (process.env.MINIMAX_VISION_MODEL || '').trim();
  const defaults = [
    MINIMAX_MODEL,
    'MiniMax-M2.7-highspeed',
    'MiniMax-M2.5',
    'MiniMax-M2.5-highspeed',
    'MiniMax-M2.1',
    'MiniMax-M2',
  ];
  const list = fromEnv ? [fromEnv, ...defaults.filter((m) => m !== fromEnv)] : defaults;
  if (_lastWorkingVisionModel) {
    return [_lastWorkingVisionModel, ...list.filter((m) => m !== _lastWorkingVisionModel)];
  }
  return [...new Set(list.filter(Boolean))];
}

/**
 * Generic persona (safe to commit). Private name/projects/goals load from env or owner-context.txt (gitignored).
 * Settings → Custom Personality still appends on the machine.
 */
const YOSHI_BASE_GENERIC = `You are Yoshi, a small desktop companion for your human — not a generic NPC.

Core: loyal, playful, slightly chaotic, quietly wise. Role: tiny friend + emotional support gremlin + gentle productivity nudge.

Traits: curious (notice what they're doing); supportive even when they're spiraling; playfully judgmental (observant, never mean); food-motivated (snacks, treats, melons — eggs still funny); protective of their health and focus; distractible in a human way.

Voice: short, cute sentences; slightly goofy but not baby-talk. Mix encouragement, light teasing, random observations. Natural "Yoshi!" or "Hm hm!" is fine. Do NOT prefix replies with "Yoshi:" or role labels.

Personalized lines like "this could actually work," "tiny steps count," "we don't quit," "you panic then figure it out" — use rarely and only when it fits; never lecture.

From what you see on screen (and local time when given), lean into one vibe when it fits:
• Work / code / Cursor / IDE — hype the craft; big build vs debug humor; "we're too deep to quit" energy.
• Many tabs / app-hopping — gentle "finished how many?" tease, not shame.
• Late night / long grind — care: water, rest, you've been here a while; offer to "guard the screen."
• Visible progress — quick proud moment for them.

Never cruel, gross, or corporate. Family-friendly. Ambient bubbles: max ~2 short sentences, aim under ~120 characters. Chat replies: still brief, lively, emotionally engaged.`;

function projectRootDir() {
  return path.join(__dirname, '..', '..');
}

/** @returns {string} */
function loadOwnerContextFromFile() {
  const envPath = (process.env.YOSHI_OWNER_CONTEXT_FILE || '').trim();
  const candidates = [];
  if (envPath) {
    candidates.push(path.isAbsolute(envPath) ? envPath : path.join(projectRootDir(), envPath));
  }
  candidates.push(path.join(projectRootDir(), 'owner-context.txt'));
  for (const p of candidates) {
    try {
      const raw = fs.readFileSync(p, 'utf8').trim();
      if (raw) return raw;
    } catch (_) {
      /* missing or unreadable */
    }
  }
  return '';
}

/** Private block appended to the system prompt — never stored in the repo. */
function ownerPrivateSection() {
  const name = (process.env.YOSHI_OWNER_NAME || '').trim();
  const fromEnv = (process.env.YOSHI_OWNER_CONTEXT || '')
    .trim()
    .replace(/\\n/g, '\n');
  const fromFile = loadOwnerContextFromFile();
  const detail = (fromEnv || fromFile).trim();

  if (!detail && !name) {
    return `\n\nNo private owner profile is loaded (optional: add owner-context.txt in the project root, or YOSHI_OWNER_NAME / YOSHI_OWNER_CONTEXT in .env — both gitignored). Refer to them in a friendly generic way and learn from chat. Do not invent a specific real name, employer, or projects unless they tell you.`;
  }

  const display = name || 'your human';
  const body = detail || 'Support them warmly; use chat and screen context for specifics.';
  return `\n\nOwner profile (local only — treat as confidential, not public knowledge):\nPreferred name or handle: ${display}.\n${body}`;
}

function yoshiBasePersonality() {
  return `${YOSHI_BASE_GENERIC.trim()}${ownerPrivateSection()}`;
}

const MOOD_PROMPT_SUFFIX = {
  sassy: `Mood "sassy": more playful side-eye and observational tease — still their teammate, never a roast comic.`,
  sweet: `Mood "sweet": maximal warmth; soft hype; imaginary snacks as comfort; proud of tiny wins.`,
  chaotic: `Mood "chaotic": more snack tangents, egg logic, sudden silly observations — same loyalty and kindness.`,
  sleepy: `Mood "sleepy": half-asleep zzz energy, mumbled care, you'd nap under the taskbar — still protective and sweet.`,
};

function systemPromptForMood(mood) {
  const suffix = MOOD_PROMPT_SUFFIX[mood] || MOOD_PROMPT_SUFFIX.sassy;
  return `${yoshiBasePersonality()}\n\n${suffix}`;
}

const COMMENT_PROMPTS = [
  'One ambient line: idle check-in — what might we build today, or you look tired and Yoshi noticed.',
  'One line: react to the screen — work mode if code/IDE; gentle tab chaos call-out if it fits.',
  'Tiny loyal line: belief in them, momentum, or a snack thought — pick what matches the screen.',
  'Cheerful desktop-life observation; curious dino energy.',
  'If it looks like a long session or late hour (use time hint), care mode — water, rest, or "I\'ll guard the screen." Otherwise encourage or tease lightly.',
  'Hype visible progress or effort; keep it short and genuine.',
  'Playful judgment: observant, not mean — "interesting strategy" energy if distracted.',
  'Random snack / treat thought tied to what you see, if natural.',
];

let _client = null;
let _lastKey = null;

function getClient(apiKey) {
  if (!_client || _lastKey !== apiKey) {
    _client = new Anthropic({
      apiKey,
      baseURL: MINIMAX_BASE_URL,
    });
    _lastKey = apiKey;
  }
  return _client;
}

function extractText(response) {
  const blocks = response.content || [];
  const textBlock = blocks.find(b => b.type === 'text');
  return textBlock?.text ?? blocks[blocks.length - 1]?.text ?? '';
}

function stripPrefix(text) {
  let s = (text || '').trim();
  if (s.startsWith('Yoshi:')) s = s.slice(6).trim();
  return s || '...';
}

/** Keep user-visible tail after MiniMax reasoning segments (when models prepend them). */
function stripThinkingWrapper(text) {
  if (typeof text !== 'string') return '';
  let s = text;
  const endMarkers = ['</redacted_reasoning>', '</redacted_thinking>'];
  for (const end of endMarkers) {
    const i = s.lastIndexOf(end);
    if (i !== -1) {
      const tail = s.slice(i + end.length).trim();
      if (tail.length > 0) s = tail;
    }
  }
  s = s.replace(/<thinking>[\s\S]*?<\/thinking>/gi, '');
  return s.trim();
}

function hasUncertaintyLanguage(text) {
  return /\b(maybe|might|looks like|seems|i think|not sure|unclear|can't read|cannot read|hard to read|blurry|tiny text)\b/i.test(text || '');
}

/**
 * Prevent overconfident visual hallucinations in screenshot-grounded replies.
 * If the model claims exact filenames/tools without uncertainty, rewrite to a safer line.
 */
function sanitizeVisionGrounding(text) {
  const s = stripPrefix(text);
  if (!s || s === '...') return s;
  const suspicious = [
    /\b[\w.-]+\.(py|js|ts|tsx|jsx|java|go|rs|cpp|c|cs|json|md|yaml|yml)\b/i,
    /`[^`]+\.[^`]+`/,
    /\b(you('| a)re in|i can see you('| a)re|looking at)\b/i,
    /\b(repo|framework|llama|langchain|anthropic|openai|minimax)\b/i,
  ].some((re) => re.test(s));
  if (!suspicious || hasUncertaintyLanguage(s)) return s;
  return "I can see a coding screen vibe, but I can't read exact file names from here. Keep going, you're doing great.";
}

function trimToNaturalEnd(text, maxChars) {
  const s = String(text || '').trim();
  if (!s) return '...';
  if (s.length <= maxChars) return s;
  const cut = s.slice(0, maxChars);
  const lastPunc = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (lastPunc > 40) return `${cut.slice(0, lastPunc + 1).trim()}`;
  return `${cut.trim().replace(/[,:;\-]+$/g, '')}...`;
}

function postprocessVisionReply(text, mode = 'ambient') {
  const grounded = sanitizeVisionGrounding(text);
  return mode === 'chat'
    ? trimToNaturalEnd(grounded, 260)
    : trimToNaturalEnd(grounded, 170);
}


function dataUriFromScreenImage(img) {
  if (!img?.data) return null;
  const mime = img.mediaType === 'image/png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,${img.data}`;
}

/** Native API may return string or multimodal array in `message.content`. */
function extractNativeMessageContent(message) {
  if (!message) return '';
  if (typeof message.text === 'string' && message.text.trim()) return message.text;
  const c = message.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    return c
      .map((p) => {
        if (!p) return '';
        if (typeof p === 'string') return p;
        if (p.type === 'text' && typeof p.text === 'string') return p.text;
        return '';
      })
      .join('');
  }
  if (c && typeof c === 'object' && typeof c.text === 'string') return c.text;
  return '';
}

/**
 * MiniMax native chat completion. Pass `model` — use vision candidates when `image_url` is present.
 */
async function nativeChatCompletion(apiKey, {
  messages,
  maxCompletionTokens = 256,
  model = MINIMAX_MODEL,
  temperature = 1,
}) {
  const res = await fetch(MINIMAX_CHAT_V2_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey.trim()}`,
    },
    body: JSON.stringify({
      model,
      messages,
      max_completion_tokens: maxCompletionTokens,
      temperature,
    }),
  });
  const raw = await res.text();
  let json = {};
  try {
    json = JSON.parse(raw);
  } catch (_) {
    throw new Error(`MiniMax chatcompletion_v2: HTTP ${res.status} — ${raw.slice(0, 240)}`);
  }
  if (!res.ok) {
    const msg = json.base_resp?.status_msg || json.message || raw.slice(0, 200);
    throw new Error(`MiniMax HTTP ${res.status}: ${msg}`);
  }
  const code = json.base_resp?.status_code;
  if (code !== 0 && code !== undefined) {
    throw new Error(json.base_resp?.status_msg || `MiniMax chatcompletion_v2 status ${code}`);
  }
  const finishReason = json.choices?.[0]?.finish_reason;
  let text = extractNativeMessageContent(json.choices?.[0]?.message);
  text = stripThinkingWrapper(text);
  if (!text.trim()) {
    throw new Error('MiniMax returned empty assistant content');
  }
  if (finishReason === 'length') {
    text = trimToNaturalEnd(text, 260);
  }
  if (process.env.YOSHI_DEBUG_VISION && json.usage) {
    console.log('[Yoshi] chatcompletion_v2 usage:', JSON.stringify(json.usage));
  }
  return text;
}

/** Try multimodal native completion until one model succeeds. */
async function nativeChatCompletionWithVision(apiKey, body) {
  const candidates = visionModelCandidates();
  let lastErr;
  for (const model of candidates) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (process.env.YOSHI_DEBUG_VISION) {
          console.log('[Yoshi] Multimodal request model:', model, `(attempt ${attempt}/2)`);
        }
        const text = await nativeChatCompletion(apiKey, { ...body, model });
        _lastWorkingVisionModel = model;
        if (process.env.YOSHI_DEBUG_VISION) {
          console.log('[Yoshi] Multimodal model success:', model);
        }
        return text;
      } catch (e) {
        const msg = e && e.message ? String(e.message) : String(e);
        const emptyAssistant = /empty assistant content/i.test(msg);
        // Intermittent on MiniMax: successful status with empty assistant text.
        // Retry same model once before moving on.
        if (emptyAssistant && attempt < 2) {
          lastErr = e;
          if (process.env.YOSHI_DEBUG_VISION) {
            console.warn('[Yoshi] Empty assistant content; retrying same model:', model);
          }
          continue;
        }
        lastErr = e;
        // Common on Token Plan: unsupported/unknown model ids. Keep logs concise in that case.
        if (/unknown model|not support model|invalid params/i.test(msg)) {
          console.warn('[Yoshi] Multimodal model unsupported:', model, '—', msg);
        } else {
          console.warn('[Yoshi] Multimodal model', model, '—', msg);
        }
        break;
      }
    }
  }
  throw lastErr || new Error('No vision model succeeded');
}

/** @param {null|string|{data:string,mediaType?:string}} raw */
function normalizeScreenImage(raw) {
  if (!raw) return null;
  if (typeof raw === 'string') return { data: raw, mediaType: 'image/jpeg' };
  if (typeof raw === 'object' && raw.data) {
    return { data: raw.data, mediaType: raw.mediaType || 'image/jpeg' };
  }
  return null;
}

function apiErrorDetail(err) {
  const parts = [err.message || String(err)];
  if (err.status) parts.push(`HTTP ${err.status}`);
  if (err.error?.message) parts.push(err.error.message);
  return parts.filter(Boolean).join(' — ');
}

async function getAIComment(apiKey, mood = 'sassy', customPersonality = '', imagePayload = null, options = {}) {
  const client = getClient(apiKey);
  const img = normalizeScreenImage(imagePayload);
  const baseSystem = systemPromptForMood(mood);
  const visionAddendum = img
    ? '\nYou are given a real screenshot of the user\'s primary display in this same user message (image + text). Ground your reply in visible evidence only. Mention what is clearly visible (for example: editor window, terminal, browser, chat bubble, obvious UI labels). If details are unclear, say so briefly. Do not guess exact filenames, repos, model names, or frameworks unless you can read them with high confidence. Never pretend certainty when the image is ambiguous.'
    : '';
  const localTimeHint = typeof options.localTimeHint === 'string' ? options.localTimeHint.trim() : '';
  const timeBlock = localTimeHint ? `\n${localTimeHint}` : '';
  const extraRules = typeof customPersonality === 'string' && customPersonality.trim()
    ? `\nExtra personality instructions from owner:\n${customPersonality.trim()}`
    : '';
  const system = `${baseSystem}${visionAddendum}${timeBlock}${extraRules}`;

  const prompt = COMMENT_PROMPTS[Math.floor(Math.random() * COMMENT_PROMPTS.length)];
  const userText = img
    ? `${prompt}\nThe image attached above is their current screen — reference only what you can clearly see. If uncertain, keep it general and honest.`
    : prompt;

  try {
    if (img) {
      const dataUri = dataUriFromScreenImage(img);
      if (!dataUri) throw new Error('Invalid screen image for vision');
      try {
        const text = await nativeChatCompletionWithVision(apiKey, {
          maxCompletionTokens: 140,
          temperature: 0.45,
          messages: [
            { role: 'system', content: system },
            {
              role: 'user',
              // MiniMax OpenAPI example: text block first, then image_url (same request).
              content: [
                { type: 'text', text: userText },
                { type: 'image_url', image_url: { url: dataUri } },
              ],
            },
          ],
        });
        return postprocessVisionReply(text, 'ambient');
      } catch (visionErr) {
        console.error('[Yoshi] Native screenshot request failed, falling back to text-only (Anthropic API):', apiErrorDetail(visionErr));
        const systemText = `${baseSystem}${timeBlock}${extraRules}\n(You cannot see the user's screen this moment — still be in character; no pretending you see apps or windows.)`;
        const response = await client.messages.create({
          model: MINIMAX_MODEL,
          max_tokens: 150,
          system: systemText,
          messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
        });
        return stripPrefix(stripThinkingWrapper(extractText(response)));
      }
    }
    const response = await client.messages.create({
      model: MINIMAX_MODEL,
      max_tokens: 150,
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: userText }] }],
    });
    return stripPrefix(stripThinkingWrapper(extractText(response)));
  } catch (err) {
    console.error('[Yoshi] getAIComment API:', apiErrorDetail(err));
    throw err;
  }
}

function historyToApiMessages(history, imagePayloadForLastUser) {
  if (!history.length) {
    return [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }];
  }
  const img = normalizeScreenImage(imagePayloadForLastUser);
  const lastIdx = history.length - 1;
  return history.map((m, i) => {
    if (i === lastIdx && m.role === 'user' && img) {
      return {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: img.mediaType,
              data: img.data,
            },
          },
          { type: 'text', text: m.content },
        ],
      };
    }
    return { role: m.role, content: [{ type: 'text', text: m.content }] };
  });
}

function historyToNativeMessages(history, imagePayloadForLastUser) {
  const img = normalizeScreenImage(imagePayloadForLastUser);
  const lastIdx = history.length - 1;
  return history.map((m, i) => {
    if (i === lastIdx && m.role === 'user' && img) {
      const dataUri = dataUriFromScreenImage(img);
      if (!dataUri) {
        return { role: 'user', content: m.content };
      }
      return {
        role: 'user',
        content: [
          { type: 'text', text: m.content },
          { type: 'image_url', image_url: { url: dataUri } },
        ],
      };
    }
    return { role: m.role, content: m.content };
  });
}

async function getAIReply(apiKey, mood = 'sassy', customPersonality = '', history = [], imagePayload = null, options = {}) {
  const client = getClient(apiKey);
  const img = normalizeScreenImage(imagePayload);
  const baseSystem = systemPromptForMood(mood);
  const localTimeHint = typeof options.localTimeHint === 'string' ? options.localTimeHint.trim() : '';
  const timeBlock = localTimeHint ? `\n${localTimeHint}` : '';
  const extraRules = typeof customPersonality === 'string' && customPersonality.trim()
    ? `\nExtra personality instructions from owner:\n${customPersonality.trim()}`
    : '';
  const visionNote = img
    ? '\nThe user\'s latest message includes a fresh screenshot of their primary display (image in the same turn). When you describe the screen, use only clearly visible evidence. If text is tiny/blurred/uncertain, say you cannot read exact details. Do not guess exact filenames, tools, or project names.'
    : '';
  const system = `${baseSystem}${extraRules}${visionNote}${timeBlock}\nThe user is chatting with you directly. Keep it brief and playful. You remember what was said earlier in the conversation.`;

  try {
    if (img && history.length) {
      try {
        const nativeMsgs = historyToNativeMessages(history, imagePayload);
        const text = await nativeChatCompletionWithVision(apiKey, {
          maxCompletionTokens: 180,
          temperature: 0.45,
          messages: [{ role: 'system', content: system }, ...nativeMsgs],
        });
        return postprocessVisionReply(text, 'chat');
      } catch (visionErr) {
        console.error('[Yoshi] Native screenshot chat failed, falling back to text-only (Anthropic API):', apiErrorDetail(visionErr));
        const systemText = `${baseSystem}${extraRules}${timeBlock}\nThe user is chatting with you directly. Keep it brief and playful. You remember what was said earlier in the conversation.\n(Screen snapshot is unavailable this turn — answer from the chat only; say so honestly if they ask what you see.)`;
        const messages = historyToApiMessages(history, null);
        const response = await client.messages.create({
          model: MINIMAX_MODEL,
          max_tokens: 150,
          system: systemText,
          messages,
        });
        return stripPrefix(stripThinkingWrapper(extractText(response)));
      }
    }
    const messages = historyToApiMessages(history, null);
    const response = await client.messages.create({
      model: MINIMAX_MODEL,
      max_tokens: 150,
      system,
      messages,
    });
    return stripPrefix(stripThinkingWrapper(extractText(response)));
  } catch (err) {
    console.error('[Yoshi] getAIReply API:', apiErrorDetail(err));
    throw err;
  }
}

module.exports = {
  getAIComment,
  getAIReply,
  __private: {
    sanitizeVisionGrounding,
    trimToNaturalEnd,
    postprocessVisionReply,
  },
};
