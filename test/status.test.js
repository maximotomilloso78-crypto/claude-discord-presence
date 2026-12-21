const test = require('node:test');
const assert = require('node:assert');
const { prettyModel, statusFor } = require('../src/status');

const cfg = { showFileNames: false };

test('prettyModel handles new and old model IDs', () => {
  assert.strictEqual(prettyModel('claude-opus-5-5'), 'Opus 5.5');
  assert.strictEqual(prettyModel('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
  assert.strictEqual(prettyModel('claude-3-5-sonnet-20241022'), 'Sonnet 3.5');
  assert.strictEqual(prettyModel('claude-opus-4-6[1m]'), 'Opus 4.6');
  assert.strictEqual(prettyModel('us.anthropic.claude-haiku-4-5-20251001-v1:0'), 'Haiku 4.5');
  assert.strictEqual(prettyModel(undefined), null);
});

test('statusFor maps hook events to readable text', () => {
  assert.strictEqual(statusFor('UserPromptSubmit', {}, cfg), 'Thinking');
  assert.strictEqual(statusFor('Stop', {}, cfg), 'Idle');
  assert.strictEqual(statusFor('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/a/b.js' } }, cfg), 'Editing a file');
  assert.strictEqual(
    statusFor('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/a/b.js' } }, { showFileNames: true }),
    'Editing b.js'
  );
  assert.strictEqual(statusFor('PreToolUse', { tool_name: 'Bash' }, cfg), 'Running a command');
  assert.strictEqual(statusFor('SomethingElse', {}, cfg), null);
});
