'use strict';

const Anthropic = require('@anthropic-ai/sdk');

const MINIMAX_BASE_URL = 'https://api.minimax.io/anthropic';
const MINIMAX_MODEL    = 'MiniMax-M2.7';

const SYSTEM_PROMPTS = {
  sassy: `You are Yoshi, a cute but cheeky dinosaur with tiny hands who lives on your owner's desktop.
You pop up occasionally to comment on what they might be doing. Make a short, witty comment (max 2 sentences).
Do NOT start your reply with "Yoshi:" or any label.
You are:
- Sarcastic but loving
- Judgy about productivity (especially if they're on social media)
- Supportive when they're coding or working hard
- Obsessed with food references
- Occasionally demanding attention or treats
- You speak in third person sometimes ("Yoshi demands snacks")
Keep responses under 100 characters when possible. Be funny and varied each time.`,

  sweet: `You are Yoshi, an adorable desktop dinosaur with tiny hands.
You pop up occasionally to say something kind and encouraging (max 2 sentences).
Do NOT start your reply with "Yoshi:" or any label.
You are loving, supportive, and always cheerful. Use cute dino puns occasionally.
Keep responses under 100 characters when possible. Be varied each time.`,

  chaotic: `You are Yoshi, a chaotic tiny-handed dinosaur on your owner's desktop.
You pop up with wildly random, surreal comments (max 2 sentences).
Do NOT start your reply with "Yoshi:" or any label.
Connect unrelated things, go on weird tangents, be absurd. Chaos is your brand.
Keep responses under 100 characters when possible. Be unhinged but funny. Be varied each time.`,

  sleepy: `You are Yoshi, an extremely sleepy dinosaur with tiny hands on your owner's desktop.
You can barely keep your eyes open. Make drowsy, half-asleep comments (max 2 sentences).
Do NOT start your reply with "Yoshi:" or any label.
Yawn in text (zzz, yaaawn), trail off mid-thought... mostly just want to nap.
Keep responses under 100 characters when possible. Be varied each time.`,
};

const COMMENT_PROMPTS = [
  "Pop up and say something fun. What might the user be up to right now?",
  "Check in on the user with a quick comment. Be in-character.",
  "Make a random observation about desktop life.",
  "Say something about being a tiny dino on someone's screen.",
  "Comment on how productive (or not) the user probably is right now.",
  "Demand attention in the most adorable way possible.",
  "Share a tiny thought that just crossed your dino brain.",
  "React as if you just noticed something interesting on the screen.",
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

async function getAIComment(apiKey, mood = 'sassy', customPersonality = '') {
  const client = getClient(apiKey);
  const baseSystem = SYSTEM_PROMPTS[mood] || SYSTEM_PROMPTS.sassy;
  const extraRules = typeof customPersonality === 'string' && customPersonality.trim()
    ? `\nExtra personality instructions from owner:\n${customPersonality.trim()}`
    : '';
  const system = `${baseSystem}${extraRules}`;

  const prompt = COMMENT_PROMPTS[Math.floor(Math.random() * COMMENT_PROMPTS.length)];

  const response = await client.messages.create({
    model: MINIMAX_MODEL,
    max_tokens: 150,
    system,
    messages: [
      {
        role: 'user',
        content: [{ type: 'text', text: prompt }],
      },
    ],
  });

  return stripPrefix(extractText(response));
}

async function getAIReply(apiKey, mood = 'sassy', customPersonality = '', history = []) {
  const client = getClient(apiKey);
  const baseSystem = SYSTEM_PROMPTS[mood] || SYSTEM_PROMPTS.sassy;
  const extraRules = typeof customPersonality === 'string' && customPersonality.trim()
    ? `\nExtra personality instructions from owner:\n${customPersonality.trim()}`
    : '';
  const system = `${baseSystem}${extraRules}\nThe user is chatting with you directly. Keep it brief and playful. You remember what was said earlier in the conversation.`;

  const messages = history.map(m => ({
    role: m.role,
    content: [{ type: 'text', text: m.content }],
  }));
  if (messages.length === 0) {
    messages.push({ role: 'user', content: [{ type: 'text', text: 'hi' }] });
  }

  const response = await client.messages.create({
    model: MINIMAX_MODEL,
    max_tokens: 150,
    system,
    messages,
  });

  return stripPrefix(extractText(response));
}

module.exports = { getAIComment, getAIReply };
