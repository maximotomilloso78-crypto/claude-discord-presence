const test = require('node:test');
const assert = require('node:assert');
const { prettyModel, prettyEffort, statusFor } = require('../src/status');
const { buildActivity } = require('../src/daemon');

const cfg = { showFileNames: false };

test('prettyModel handles new and old model IDs', () => {
  assert.strictEqual(prettyModel('claude-opus-5-5'), 'Opus 5.5');
  assert.strictEqual(prettyModel('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
  assert.strictEqual(prettyModel('claude-3-5-sonnet-20241022'), 'Sonnet 3.5');
  assert.strictEqual(prettyModel('claude-opus-4-6[1m]'), 'Opus 4.6');
  assert.strictEqual(prettyModel('us.anthropic.claude-haiku-4-5-20251001-v1:0'), 'Haiku 4.5');
  assert.strictEqual(prettyModel(undefined), null);
});

test('prettyEffort names every effort level', () => {
  assert.strictEqual(prettyEffort('low'), 'Low effort');
  assert.strictEqual(prettyEffort('medium'), 'Medium effort');
  assert.strictEqual(prettyEffort('high'), 'High effort');
  assert.strictEqual(prettyEffort('xhigh'), 'Extra high effort');
  assert.strictEqual(prettyEffort('max'), 'Max effort');
  assert.strictEqual(prettyEffort('turbo'), null);
});

test('statusFor maps hook events to text and badge kind', () => {
  assert.deepStrictEqual(statusFor('UserPromptSubmit', {}, cfg), { text: 'Thinking', kind: 'think' });
  assert.deepStrictEqual(statusFor('Stop', {}, cfg), { text: 'Idle', kind: 'idle' });
  assert.deepStrictEqual(statusFor('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/a/b.js' } }, cfg), {
    text: 'Editing a file',
    kind: 'edit',
  });
  assert.strictEqual(
    statusFor('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/a/b.js' } }, { showFileNames: true }).text,
    'Editing b.js'
  );
  assert.strictEqual(statusFor('PreToolUse', { tool_name: 'PowerShell' }, cfg).kind, 'run');
  assert.strictEqual(statusFor('PreToolUse', { tool_name: 'Agent' }, cfg).kind, 'agent');
  assert.strictEqual(statusFor('SomethingElse', {}, cfg), null);
});

test('buildActivity counts chats, working chats and agents', () => {
  const now = 1_000_000_000_000;
  const sessions = [
    { project: 'game', model: 'Opus 5.5', effortLabel: 'High effort', status: 'Editing a file', kind: 'edit', agents: 2, startedAt: now - 3_600_000, updatedAt: now - 1000,
      stats: { prompts: 4, tools: 30, edit: 12, run: 5, read: 3, search: 2 } },
    { project: 'site', model: 'Sonnet 4.5', status: 'Idle', kind: 'idle', agents: 0, startedAt: now - 60_000, updatedAt: now - 5000 },
    { project: 'old', status: 'Idle', kind: 'idle', startedAt: now - 9e7, updatedAt: now - 9e7 },
  ];
  const a = buildActivity(sessions, now);
  assert.strictEqual(a.state, 'Editing a file · Opus 5.5 · High effort · 2 agents');
  assert.strictEqual(a.assets.small_image, 'st_edit');
  assert.match(a.assets.large_text, /Opus 5\.5 \(High effort\) · 1h 0m session · 4 prompts/);
  // the top line rotates through project, chats and stats
  const lines = new Set([0, 1, 2].map((i) => buildActivity(sessions, now + i * 15000).details));
  assert.deepStrictEqual([...lines].sort(), [
    '12 edits · 5 commands · 5 lookups',
    '2 projects · 1 working · 2 agents',
    'Working on game',
  ]);
  assert.strictEqual(buildActivity([], now), null);
});
