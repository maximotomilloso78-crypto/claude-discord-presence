#!/usr/bin/env node
// Background process: keeps one connection to Discord and shows the status of
// the most recently active Claude Code session as your Rich Presence.

const fs = require('fs');
const path = require('path');
const { DiscordIPC } = require('./ipc');
const { SESSIONS_DIR, PID_FILE, LOG_FILE, ensureDirs, loadConfig } = require('./config');

const POLL_MS = 1500;
const MIN_SEND_MS = 4000; // Discord allows ~5 activity updates per 20 s
const RECONNECT_MS = 15000;
const STALE_MS = 6 * 60 * 60 * 1000; // forget sessions that crashed without SessionEnd

const cfg = loadConfig();
let rpc = null;
let connecting = false;
let lastSent = '';
let lastSentAt = 0;
let lastActivityAt = Date.now();

function log(msg) {
  try {
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${msg}\n`);
  } catch {}
}

function readSessions() {
  const out = [];
  let files = [];
  try {
    files = fs.readdirSync(SESSIONS_DIR).filter((f) => f.endsWith('.json'));
  } catch {}
  for (const f of files) {
    const full = path.join(SESSIONS_DIR, f);
    try {
      const s = JSON.parse(fs.readFileSync(full, 'utf8'));
      if (Date.now() - s.updatedAt > STALE_MS) fs.rmSync(full, { force: true });
      else out.push(s);
    } catch {}
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

function buildActivity(sessions) {
  if (!sessions.length) return null;
  const s = sessions[0];
  const status = s.status === 'Idle' ? 'Idle' : `Currently ${s.status}`;
  const state = s.model ? `${status} · Using ${s.model}` : status;
  const details = cfg.showProject ? `Working on ${s.project}` : 'Coding with Claude';
  const activity = {
    details: details.slice(0, 128),
    state: state.slice(0, 128),
    timestamps: { start: s.startedAt },
    assets: { large_image: cfg.largeImage, large_text: cfg.largeText },
    instance: false,
  };
  if (sessions.length > 1) activity.party = { size: [1, sessions.length] };
  return activity;
}

async function connect() {
  if (connecting || (rpc && rpc.ready)) return;
  connecting = true;
  const client = new DiscordIPC(cfg.clientId);
  client.onClose = () => {
    log('Discord connection closed');
    rpc = null;
    lastSent = '';
  };
  try {
    await client.connect();
    rpc = client;
    log('Connected to Discord');
  } catch (err) {
    log(`Could not connect: ${err.message}`);
  }
  connecting = false;
}

function tick() {
  const sessions = readSessions();
  if (sessions.length) lastActivityAt = Math.max(lastActivityAt, sessions[0].updatedAt);

  if (Date.now() - lastActivityAt > cfg.idleExitMinutes * 60 * 1000) shutdown('idle');

  if (!rpc || !rpc.ready) return;
  const activity = buildActivity(sessions);
  const key = JSON.stringify(activity);
  if (key === lastSent || Date.now() - lastSentAt < MIN_SEND_MS) return;
  rpc.setActivity(activity);
  lastSent = key;
  lastSentAt = Date.now();
}

function shutdown(reason) {
  log(`Stopping (${reason})`);
  try {
    if (rpc) rpc.setActivity(null);
  } catch {}
  try {
    if (parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10) === process.pid) fs.rmSync(PID_FILE);
  } catch {}
  setTimeout(() => process.exit(0), 300);
}

function main() {
  if (!cfg.clientId) {
    console.error('No Discord client ID set. Run: node src/install.js --client-id <id>');
    process.exit(1);
  }
  ensureDirs();
  // Two hooks can fire at once and both start a daemon: only one may stay.
  try {
    const other = parseInt(fs.readFileSync(PID_FILE, 'utf8'), 10);
    if (other && other !== process.pid) {
      process.kill(other, 0);
      process.exit(0);
    }
  } catch {}
  fs.writeFileSync(PID_FILE, String(process.pid));
  log(`Daemon started (pid ${process.pid})`);
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  connect();
  setInterval(() => {
    if (!rpc && !connecting) connect();
  }, RECONNECT_MS);
  setInterval(tick, POLL_MS);
}

if (require.main === module) main();

module.exports = { buildActivity };
