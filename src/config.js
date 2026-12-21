// Shared paths and settings.

const fs = require('fs');
const os = require('os');
const path = require('path');

const HOME_DIR = path.join(os.homedir(), '.claude-discord-presence');
const SESSIONS_DIR = path.join(HOME_DIR, 'sessions');
const CONFIG_FILE = path.join(HOME_DIR, 'config.json');
const PID_FILE = path.join(HOME_DIR, 'daemon.pid');
const LOG_FILE = path.join(HOME_DIR, 'daemon.log');
const STOP_FILE = path.join(HOME_DIR, 'stop'); // the daemon exits when this appears

const DEFAULTS = {
  clientId: '',
  largeImage: 'claude', // Rich Presence art asset key (or an https:// image URL)
  largeText: 'Claude Code',
  showProject: true, // "Working on <folder name>"
  showFileNames: false, // "Editing main.js" instead of "Editing a file"
  showBadges: true, // small status icon (art assets st_think, st_edit, ...)
  showStats: true, // rotate in "12 edits · 4 commands · 30 tools"
  showEffort: true, // "Opus 5.5 · High effort"
  rotateSeconds: 15, // how often the top line switches
  openWindowMinutes: 120, // a chat counts as "open" if active within this time
  memberListShows: 'state', // what the member list shows: 'name' | 'state' | 'details'
  buttons: [{ label: 'Get this status', url: 'https://github.com/maximotomilloso78-crypto/claude-discord-presence' }],
  idleExitMinutes: 30, // daemon quits after this long with no activity
};

function ensureDirs() {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

function loadConfig() {
  try {
    return { ...DEFAULTS, ...JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) };
  } catch {
    return { ...DEFAULTS };
  }
}

function saveConfig(cfg) {
  ensureDirs();
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
}

module.exports = { HOME_DIR, SESSIONS_DIR, CONFIG_FILE, PID_FILE, LOG_FILE, STOP_FILE, DEFAULTS, ensureDirs, loadConfig, saveConfig };
