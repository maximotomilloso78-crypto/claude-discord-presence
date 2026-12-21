// Turns Claude Code hook events into short, human-readable status text.

const fs = require('fs');
const path = require('path');

const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];

// Each status has a "kind", which picks the small badge icon (art asset `st_<kind>`).
const KINDS = ['think', 'edit', 'read', 'run', 'search', 'web', 'agent', 'tool', 'idle', 'wait'];

// "claude-opus-5-5" -> "Opus 5.5", "claude-3-5-sonnet-20241022" -> "Sonnet 3.5"
function prettyModel(id) {
  if (!id || typeof id !== 'string') return null;
  const clean = id
    .toLowerCase()
    .replace(/\[.*?\]/g, '')
    .replace(/^.*?claude-/, '')
    .replace(/-v\d+(:\d+)?$/, '')
    .replace(/-\d{8}$/, '');
  const parts = clean.split('-');
  const family = parts.find((p) => FAMILIES.includes(p));
  if (!family) return id;
  const version = parts.filter((p) => /^\d+$/.test(p)).join('.');
  const name = family[0].toUpperCase() + family.slice(1);
  return version ? `${name} ${version}` : name;
}

const EFFORTS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };

// "xhigh" -> "Extra high effort"
function prettyEffort(level) {
  const name = EFFORTS[String(level || '').toLowerCase()];
  return name ? `${name} effort` : null;
}

// Hook payloads don't always carry the model or effort, but every reply in the
// transcript does ("model": "...", "effort": "high"). Read the newest of each.
function readTranscript(transcriptPath) {
  const out = { modelId: null, effort: null };
  try {
    const stat = fs.statSync(transcriptPath);
    const size = Math.min(stat.size, 256 * 1024);
    const fd = fs.openSync(transcriptPath, 'r');
    const buf = Buffer.alloc(size);
    fs.readSync(fd, buf, 0, size, stat.size - size);
    fs.closeSync(fd);
    const text = buf.toString('utf8');
    const ids = [...text.matchAll(/"model"\s*:\s*"([^"]+)"/g)]
      .map((m) => m[1])
      .filter((m) => m.includes('claude') || FAMILIES.some((f) => m.includes(f)));
    const efforts = [...text.matchAll(/"effort"\s*:\s*"([a-z]+)"/g)].map((m) => m[1]).filter((e) => e in EFFORTS);
    if (ids.length) out.modelId = ids[ids.length - 1];
    if (efforts.length) out.effort = efforts[efforts.length - 1];
  } catch {}
  return out;
}

function fileLabel(input, cfg) {
  const p = input && (input.file_path || input.path || input.notebook_path);
  if (cfg.showFileNames && p) return path.basename(p);
  return 'a file';
}

// Which counter a tool call adds to.
function toolCategory(tool) {
  const t = (tool || '').toLowerCase();
  if (['edit', 'write', 'multiedit', 'notebookedit'].includes(t)) return 'edit';
  if (t === 'read') return 'read';
  if (['bash', 'powershell'].includes(t)) return 'run';
  if (['grep', 'glob'].includes(t)) return 'search';
  if (['websearch', 'webfetch'].includes(t) || t.includes('browser')) return 'web';
  if (['task', 'agent'].includes(t)) return 'agent';
  return 'tool';
}

function toolStatus(tool, input, cfg) {
  const kind = toolCategory(tool);
  const text = {
    edit: `Editing ${fileLabel(input, cfg)}`,
    read: `Reading ${fileLabel(input, cfg)}`,
    run: 'Running a command',
    search: 'Searching the code',
    web: 'Browsing the web',
    agent: 'Launching an agent',
    tool: 'Using a tool',
  }[kind];
  return { text, kind };
}

// Returns { text, kind } for an event, or null to keep the previous status.
function statusFor(event, payload, cfg) {
  switch (event) {
    case 'SessionStart':
    case 'SessionEnd':
    case 'Stop':
      return { text: 'Idle', kind: 'idle' };
    case 'UserPromptSubmit':
    case 'PostToolUse':
    case 'SubagentStop':
      return { text: 'Thinking', kind: 'think' };
    case 'PreToolUse':
      return toolStatus(payload.tool_name, payload.tool_input, cfg);
    case 'Notification':
      return { text: 'Waiting for you', kind: 'wait' };
    case 'PreCompact':
      return { text: 'Compacting memory', kind: 'think' };
    default:
      return null;
  }
}

module.exports = { KINDS, prettyModel, prettyEffort, readTranscript, statusFor, toolCategory };
