#!/usr/bin/env node
// Adds (or removes) the Claude Code hooks and saves your Discord client ID.
//   node src/install.js --client-id 123456789012345678
//   node src/install.js --uninstall

const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadConfig, saveConfig, ensureDirs, CONFIG_FILE, STOP_FILE } = require('./config');

const SETTINGS = path.join(os.homedir(), '.claude', 'settings.json');
const HOOK_SCRIPT = path.join(__dirname, 'hook.js').replace(/\\/g, '/');
const MARKER = 'claude-discord-presence';
const COMMAND = `node "${HOOK_SCRIPT}"`;

const EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PostToolUse',
  'Notification',
  'Stop',
  'SubagentStop',
  'PreCompact',
  'SessionEnd',
];
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse']);

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

function readSettings() {
  try {
    return JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw new Error(`Could not read ${SETTINGS}: ${err.message}`);
  }
}

function writeSettings(settings) {
  fs.mkdirSync(path.dirname(SETTINGS), { recursive: true });
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, `${SETTINGS}.bak`);
  fs.writeFileSync(SETTINGS, JSON.stringify(settings, null, 2) + '\n');
}

// Drop our own entries so installing twice never duplicates hooks.
function removeOurs(settings) {
  if (!settings.hooks) return;
  for (const event of Object.keys(settings.hooks)) {
    settings.hooks[event] = settings.hooks[event]
      .map((group) => ({ ...group, hooks: (group.hooks || []).filter((h) => !String(h.command).includes(MARKER)) }))
      .filter((group) => group.hooks.length);
    if (!settings.hooks[event].length) delete settings.hooks[event];
  }
  if (!Object.keys(settings.hooks).length) delete settings.hooks;
}

function install() {
  const cfg = loadConfig();
  const id = arg('--client-id');
  if (id) {
    if (!/^\d{15,22}$/.test(id)) throw new Error('The client ID should be a long number from the Discord Developer Portal.');
    cfg.clientId = id;
  }
  if (!cfg.clientId) throw new Error('Pass your Discord application ID: node src/install.js --client-id <id>');
  saveConfig(cfg);

  const settings = readSettings();
  removeOurs(settings);
  settings.hooks = settings.hooks || {};
  for (const event of EVENTS) {
    const group = { hooks: [{ type: 'command', command: COMMAND, timeout: 10 }] };
    if (TOOL_EVENTS.has(event)) group.matcher = '*';
    settings.hooks[event] = [...(settings.hooks[event] || []), group];
  }
  writeSettings(settings);

  console.log(`Hooks added to ${SETTINGS} (backup: settings.json.bak)`);
  console.log(`Config saved to ${CONFIG_FILE}`);
  console.log('Start a new Claude Code session and your Discord status will update.');
}

function uninstall() {
  const settings = readSettings();
  removeOurs(settings);
  writeSettings(settings);
  // Ask the daemon to stop itself instead of killing a saved PID, which the
  // system may have reused for an unrelated program.
  ensureDirs();
  fs.writeFileSync(STOP_FILE, '');
  console.log('Hooks removed. The daemon clears your status and stops within 2 seconds.');
}

try {
  if (process.argv.includes('--uninstall')) uninstall();
  else install();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
