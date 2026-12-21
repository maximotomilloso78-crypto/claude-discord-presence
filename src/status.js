// Turns Claude Code hook events into short, human-readable status text.

const fs = require('fs');
const path = require('path');

const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable'];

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

// The model isn't in every hook payload, so read it from the end of the transcript.
function modelFromTranscript(transcriptPath) {
  try {
    const stat = fs.statSync(transcriptPath);
    const size = Math.min(stat.size, 256 * 1024);
    const fd = fs.openSync(transcriptPath, 'r');
    const buf = Buffer.alloc(size);
    fs.readSync(fd, buf, 0, size, stat.size - size);
    fs.closeSync(fd);
    const matches = [...buf.toString('utf8').matchAll(/"model"\s*:\s*"([^"]+)"/g)];
    const ids = matches.map((m) => m[1]).filter((m) => m.includes('claude') || FAMILIES.some((f) => m.includes(f)));
    return ids.length ? ids[ids.length - 1] : null;
  } catch {
    return null;
  }
}

function fileLabel(input, cfg) {
  const p = input && (input.file_path || input.path || input.notebook_path);
  if (cfg.showFileNames && p) return path.basename(p);
  return 'a file';
}

function toolStatus(tool, input, cfg) {
  const t = (tool || '').toLowerCase();
  if (['edit', 'write', 'multiedit', 'notebookedit'].includes(t)) return `Editing ${fileLabel(input, cfg)}`;
  if (t === 'read') return `Reading ${fileLabel(input, cfg)}`;
  if (['bash', 'powershell'].includes(t)) return 'Running a command';
  if (['grep', 'glob'].includes(t)) return 'Searching the code';
  if (['websearch', 'webfetch'].includes(t)) return 'Browsing the web';
  if (['task', 'agent'].includes(t)) return 'Running sub-agents';
  if (t.startsWith('mcp__')) return 'Using a tool';
  return 'Working';
}

// Returns the status line for an event, or null to keep the previous one.
function statusFor(event, payload, cfg) {
  switch (event) {
    case 'SessionStart':
      return 'Idle';
    case 'UserPromptSubmit':
    case 'PostToolUse':
    case 'SubagentStop':
      return 'Thinking';
    case 'PreToolUse':
      return toolStatus(payload.tool_name, payload.tool_input, cfg);
    case 'Notification':
      return 'Waiting for you';
    case 'Stop':
      return 'Idle';
    case 'PreCompact':
      return 'Compacting memory';
    default:
      return null;
  }
}

module.exports = { prettyModel, modelFromTranscript, statusFor };
