#!/usr/bin/env node
// Called by Claude Code hooks. Reads the event JSON from stdin, saves the
// session's status and stats to a small file, and makes sure the daemon runs.
//
// It must be fast, print nothing, and NEVER fail: a hook that crashes can block
// Claude's tools. So every require and every step runs inside one try/catch,
// and the process always exits with code 0.

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => (data += c));
    process.stdin.on('end', () => resolve(data));
    setTimeout(() => resolve(data), 2000);
  });
}

const EMPTY_STATS = { prompts: 0, tools: 0, edit: 0, read: 0, run: 0, search: 0, web: 0, agent: 0, tool: 0 };

// Updates counters and the running-agent count for one event.
function count(session, event, payload, toolCategory) {
  const stats = { ...EMPTY_STATS, ...(session.stats || {}) };
  let agents = session.agents || 0;

  if (event === 'SessionStart') agents = 0;
  if (event === 'UserPromptSubmit') stats.prompts++;
  if (event === 'PreToolUse') {
    const cat = toolCategory(payload.tool_name);
    stats.tools++;
    stats[cat] = (stats[cat] || 0) + 1;
    if (cat === 'agent') agents++;
  }
  if (event === 'SubagentStop') agents = Math.max(0, agents - 1);

  return { stats, agents };
}

async function main() {
  const fs = require('fs');
  const path = require('path');
  const { spawn } = require('child_process');
  const { SESSIONS_DIR, PID_FILE, ensureDirs, loadConfig } = require('./config');
  const { prettyModel, prettyEffort, readTranscript, statusFor, toolCategory } = require('./status');

  const isRunning = (pid) => {
    try {
      process.kill(pid, 0);
      return true;
    } catch (err) {
      return err.code === 'EPERM';
    }
  };

  const ensureDaemon = () => {
    try {
      const pid = parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
      if (pid && isRunning(pid)) return;
    } catch {}
    spawn(process.execPath, [path.join(__dirname, 'daemon.js')], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    }).unref();
  };

  const payload = JSON.parse((await readStdin()) || '{}');
  const event = payload.hook_event_name || process.argv[2];
  const cfg = loadConfig();
  ensureDirs();

  const id = String(payload.session_id || 'default').replace(/[^a-zA-Z0-9_-]/g, '');
  const file = path.join(SESSIONS_DIR, `${id}.json`);

  // SessionEnd doesn't delete the file: the desktop app can end and resume a
  // session between turns, which made the status vanish. It becomes "Idle" and
  // the daemon drops it once it's older than openWindowMinutes.
  let session = {};
  try {
    session = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}

  const now = Date.now();
  const cwd = payload.cwd || session.cwd || process.cwd();
  const fromTranscript = readTranscript(payload.transcript_path);
  const modelId =
    (payload.model && (payload.model.id || payload.model)) || fromTranscript.modelId || session.modelId;
  // Hooks send effort as { "level": "high" }; the transcript stores the plain word.
  const payloadEffort = payload.effort && (typeof payload.effort === 'string' ? payload.effort : payload.effort.level);
  const oldEffort = session.effort && (typeof session.effort === 'string' ? session.effort : session.effort.level);
  const effort = payloadEffort || fromTranscript.effort || oldEffort || null;
  const status = statusFor(event, payload, cfg) || { text: session.status || 'Idle', kind: session.kind || 'idle' };

  session = {
    ...session,
    ...count(session, event, payload, toolCategory),
    cwd,
    project: path.basename(cwd),
    modelId: modelId || null,
    model: prettyModel(modelId) || session.model || null,
    effort,
    effortLabel: prettyEffort(effort),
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
