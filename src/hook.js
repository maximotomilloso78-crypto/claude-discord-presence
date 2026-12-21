#!/usr/bin/env node
// Called by Claude Code hooks. Reads the event JSON from stdin, saves the
// session's status to a small file, and makes sure the daemon is running.
// It must be fast, print nothing, and never fail: Claude Code waits on it.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { SESSIONS_DIR, PID_FILE, ensureDirs, loadConfig } = require('./config');
const { prettyModel, modelFromTranscript, statusFor } = require('./status');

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

  session = {
    ...session,
    cwd,
    project: path.basename(cwd),
    modelId: modelId || null,
    model: prettyModel(modelId) || session.model || null,
    status: statusFor(event, payload, cfg) || session.status || 'Idle',
    startedAt: session.startedAt || now,
    updatedAt: now,
  };

  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(session));
  fs.renameSync(tmp, file);

  if (cfg.clientId) ensureDaemon();
}

main()
  .catch(() => {})
  .finally(() => process.exit(0));
