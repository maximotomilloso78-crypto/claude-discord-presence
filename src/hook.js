#!/usr/bin/env node
// Called by Claude Code hooks. Reads the event JSON from stdin, saves the
// session's status and stats to a small file, and makes sure the daemon runs.
// It must be fast, print nothing, and never fail: Claude Code waits on it.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { SESSIONS_DIR, PID_FILE, ensureDirs, loadConfig } = require('./config');
const { prettyModel, modelFromTranscript, statusFor, toolCategory } = require('./status');

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => resolve(data));
    setTimeout(() => resolve(data), 2000);
  });
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function ensureDaemon() {
  try {
    const pid = parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
    if (pid && isRunning(pid)) return;
  } catch {}
  const child = spawn(process.execPath, [path.join(__dirname, 'daemon.js')], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  child.unref();
}

function safeId(id) {
  return String(id || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
}

const EMPTY_STATS = { prompts: 0, tools: 0, edit: 0, read: 0, run: 0, search: 0, web: 0, agent: 0, tool: 0 };

// Updates counters and the running-agent count for one event.
function count(session, event, payload) {
  const stats = { ...EMPTY_STATS, ...(session.stats || {}) };
  let agents = session.agents || 0;

  if (event === 'SessionStart') agents = 0;
  if (event === 'UserPromptSubmit') stats.prompts++;
  if (event === 'PreToolUse') {
    const cat = toolCategory(payload.tool_name);
    stats.tools++;
    stats[cat]++;
    if (cat === 'agent') agents++;
  }
  if (event === 'SubagentStop') agents = Math.max(0, agents - 1);

  return { stats, agents };
}

async function main() {
  const payload = JSON.parse((await readStdin()) || '{}');
  const event = payload.hook_event_name || process.argv[2];
  const cfg = loadConfig();
  ensureDirs();

  const file = path.join(SESSIONS_DIR, `${safeId(payload.session_id)}.json`);

  if (event === 'SessionEnd') {
    fs.rmSync(file, { force: true });
    return;
  }

  let session = {};
  try {
    session = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}

  const now = Date.now();
  const cwd = payload.cwd || session.cwd || process.cwd();
  const modelId =
    (payload.model && (payload.model.id || payload.model)) ||
    modelFromTranscript(payload.transcript_path) ||
    session.modelId;
  const status = statusFor(event, payload, cfg) || { text: session.status || 'Idle', kind: session.kind || 'idle' };

  session = {
    ...session,
    ...count(session, event, payload),
    cwd,
    project: path.basename(cwd),
    modelId: modelId || null,
    model: prettyModel(modelId) || session.model || null,
    status: status.text,
    kind: status.kind,
    startedAt: session.startedAt || now,
    updatedAt: now,
  };

  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(session));
  fs.renameSync(tmp, file);

  if (cfg.clientId) ensureDaemon();
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
