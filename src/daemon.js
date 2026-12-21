#!/usr/bin/env node
// Background process: keeps one connection to Discord and shows the status of
// the most recently active Claude Code session as your Rich Presence.

const fs = require('fs');
const path = require('path');
const { DiscordIPC } = require('./ipc');
const { SESSIONS_DIR, PID_FILE, LOG_FILE, STOP_FILE, ensureDirs, loadConfig } = require('./config');

const POLL_MS = 1500;
const MIN_SEND_MS = 4000; // Discord allows ~5 activity updates per 20 s
const RECONNECT_MS = 15000;
const STALE_MS = 6 * 60 * 60 * 1000; // delete session files untouched this long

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
      if (Date.now() - s.updatedAt > Math.max(STALE_MS, cfg.openWindowMinutes * 60000)) fs.rmSync(full, { force: true });
      else out.push(s);
    } catch {}
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const DISPLAY_TYPES = { name: 0, state: 1, details: 2 };
const WORKING_MS = 10 * 60 * 1000; // a busy status older than this counts as stalled

function duration(ms) {
  const m = Math.floor(ms / 60000);
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

function isWorking(s, now) {
  return !['idle', 'wait'].includes(s.kind) && now - s.updatedAt < WORKING_MS;
}

// Distinct project folders, so two chats in one folder count once.
const projectCount = (list) => new Set(list.map((x) => (x.cwd || x.project || '').toLowerCase())).size;

// Lines that take turns on the top row.
function rotatingLines(s, open, working, agents) {
  const lines = [cfg.showProject ? `Working on ${s.project}` : 'Coding with Claude'];
  const projects = projectCount(open);
  if (projects > 1 || agents > 0) {
    const parts = [plural(projects, 'project'), `${projectCount(working)} working`];
    if (agents > 0) parts.push(plural(agents, 'agent'));
    lines.push(parts.join(' · '));
  }
  const st = s.stats || {};
  if (cfg.showStats && st.tools > 0) {
    const parts = [];
    if (st.edit) parts.push(plural(st.edit, 'edit'));
    if (st.run) parts.push(plural(st.run, 'command'));
    if (st.search + st.read) parts.push(plural(st.search + st.read, 'lookup'));
    parts.push(plural(st.tools, 'tool call'));
    lines.push(parts.slice(0, 3).join(' · '));
  }
  return lines;
}

function buildActivity(sessions, now = Date.now()) {
  const open = sessions.filter((s) => now - s.updatedAt < cfg.openWindowMinutes * 60 * 1000);
  if (!open.length) return null;
  const working = open.filter((s) => isWorking(s, now));
  // Show the newest busy chat; if none is busy, the newest chat.
  const s = working[0] || open[0];
  const agents = open.reduce((n, x) => n + (x.agents || 0), 0);

  const lines = rotatingLines(s, open, working, agents);
  const details = lines[Math.floor(now / (cfg.rotateSeconds * 1000)) % lines.length];

  const stateParts = [s.status];
  if (s.model) stateParts.push(s.model);
  if (cfg.showEffort && s.effortLabel) stateParts.push(s.effortLabel);
  if (agents > 0) stateParts.push(plural(agents, 'agent'));

  const modelName = [s.model, s.effortLabel && `(${s.effortLabel})`].filter(Boolean).join(' ');
  const tooltip = [modelName || cfg.largeText, `${duration(now - s.startedAt)} session`];
  if (s.stats && s.stats.prompts) tooltip.push(plural(s.stats.prompts, 'prompt'));

  const activity = {
    type: 0,
    details: details.slice(0, 128),
    state: stateParts.join(' · ').slice(0, 128),
    timestamps: { start: s.startedAt },
    assets: { large_image: cfg.largeImage, large_text: tooltip.join(' · ').slice(0, 128) },
    instance: false,
  };
  if (cfg.showBadges && s.kind) {
    activity.assets.small_image = `st_${s.kind}`;
    activity.assets.small_text = s.status.slice(0, 128);
  }
  if (cfg.memberListShows in DISPLAY_TYPES) activity.status_display_type = DISPLAY_TYPES[cfg.memberListShows];
  const buttons = (cfg.buttons || []).filter((b) => b && b.label && /^https?:\/\//.test(b.url)).slice(0, 2);
  if (buttons.length) activity.buttons = buttons.map((b) => ({ label: b.label.slice(0, 32), url: b.url }));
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
  if (fs.existsSync(STOP_FILE)) {
    fs.rmSync(STOP_FILE, { force: true });
    return shutdown('stop requested');
  }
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
  fs.rmSync(STOP_FILE, { force: true }); // a leftover stop request must not stop this new daemon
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
