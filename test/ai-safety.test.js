const test = require('node:test');
const assert = require('node:assert/strict');

const { __private } = require('../src/main/ai');

test('sanitizeVisionGrounding rewrites overconfident specific claims', () => {
  const input = "You're in VS Code looking at `05_memory_chat_history.py` and using Llama.";
  const out = __private.sanitizeVisionGrounding(input);
  assert.match(out, /can't read exact file names/i);
});

test('sanitizeVisionGrounding preserves uncertain phrasing', () => {
  const input = "Looks like a code editor, maybe VS Code, but I can't read tiny text.";
  const out = __private.sanitizeVisionGrounding(input);
  assert.equal(out, input);
});

test('trimToNaturalEnd trims long text without hard cut', () => {
  const input = 'A'.repeat(200) + '. Final sentence.';
  const out = __private.trimToNaturalEnd(input, 120);
  assert.ok(out.length <= 123);
});

test('postprocessVisionReply keeps ambient messages short', () => {
  const input = 'Looks like a coding window with panels open and some chat on the side. '.repeat(8);
  const out = __private.postprocessVisionReply(input, 'ambient');
  assert.ok(out.length <= 173);
});

