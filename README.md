# claude-discord-presence

Show what **Claude Code** is doing as your **Discord Rich Presence**: a live status badge, how many chats and agents are running, session stats, the model and a timer.

```
Playing ClaudeCode                         [logo + live status badge]
3 projects · 2 working · 2 agents          <- rotates every 15 s
Editing a file · Opus 5.5 · High effort · 2 agents
16:20 elapsed                              [ Get this status ]
```

**Features**
- **Live status badge.** A small icon on the logo changes with what Claude is doing.
- **Multi-project aware.** It counts open projects, how many are working, and running sub-agents across all sessions, and shows the busiest one.
- **Effort level:** Low, Medium, High, Extra high or Max, read live from the session.
- **Rotating top line:** the project → projects/agents → session stats (`12 edits · 5 commands · 30 tool calls`).
- **Hover tooltip:** the model and effort, session length and number of prompts.
- **Crash-proof hook.** It always exits cleanly, so it can never block Claude's tools.
- **Button** linking to this repo (visible to others), and the status in the member list.
- **No dependencies.** It speaks Discord's local IPC protocol directly with Node's standard library.

| Claude Code is… | Status | Badge |
|---|---|---|
| reading your prompt / between steps | `Thinking` | <img src="assets/badges/st_think.png" width="20"> |
| editing or writing files | `Editing a file` | <img src="assets/badges/st_edit.png" width="20"> |
| reading files | `Reading a file` | <img src="assets/badges/st_read.png" width="20"> |
| running a shell command | `Running a command` | <img src="assets/badges/st_run.png" width="20"> |
| searching the code | `Searching the code` | <img src="assets/badges/st_search.png" width="20"> |
| searching or browsing the web | `Browsing the web` | <img src="assets/badges/st_web.png" width="20"> |
| launching sub-agents | `Launching an agent` | <img src="assets/badges/st_agent.png" width="20"> |
| using another tool (MCP) | `Using a tool` | <img src="assets/badges/st_tool.png" width="20"> |
| waiting for your answer | `Waiting for you` | <img src="assets/badges/st_wait.png" width="20"> |
| finished its turn | `Idle` | <img src="assets/badges/st_idle.png" width="20"> |

**No dependencies.** It speaks Discord's local IPC protocol directly and uses only Node's standard library.

## How it works

```
Claude Code --hook event (stdin JSON)--> hook.js --writes--> ~/.claude-discord-presence/sessions/<id>.json
                                            |                                   |
                                            +--starts if needed--> daemon.js <--reads every 1.5 s
                                                                    |
                                                     Discord IPC (named pipe / unix socket)
                                                                    v
                                                           Your Discord status
```

- **`src/hook.js`**: runs on each [Claude Code hook](https://docs.claude.com/en/docs/claude-code/hooks) (`UserPromptSubmit`, `PreToolUse`, `Stop`, …). It turns the event into a status line, reads the model from the session transcript, writes a small JSON file, and exits within milliseconds. It never prints anything, so it can't affect Claude.
- **`src/daemon.js`**: a background process holding one Discord connection. It picks the newest session, builds the activity, and stays under Discord's rate limit (about 5 updates per 20 s). It reconnects if Discord restarts and quits itself after 30 idle minutes.
- **`src/ipc.js`**: a minimal Discord RPC client: handshake, framing, ping/pong and `SET_ACTIVITY`.

## Setup

You need [Node.js 18+](https://nodejs.org) and the Discord desktop app.

**1. Create a Discord application** (its name is what appears after "Playing")
1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) → **New Application** → name it, e.g. `ClaudeCode`.
2. Copy the **Application ID** from *General Information*.
3. Under **Rich Presence → Art Assets**, upload [`assets/icon.png`](assets/icon.png) named `claude`, and the 10 files in [`assets/badges/`](assets/badges) (their file names `st_think`, `st_edit`, … become the asset names). Redraw them with `python assets/make_badges.py`.

**2. Install**
```bash
git clone https://github.com/maximotomilloso78-crypto/claude-discord-presence.git
cd claude-discord-presence
node src/install.js --client-id <your-application-id>
```
This adds the hooks to `~/.claude/settings.json` (your old file is kept as `settings.json.bak`).

**3. Start a new Claude Code session.** Your status appears in Discord within a few seconds.

Also check that Discord → *Settings → Activity Privacy → Share your detected activities* is on.

## Options

Edit `~/.claude-discord-presence/config.json`:

| Key | Default | What it does |
|---|---|---|
| `showProject` | `true` | Show the folder name; `false` shows "Coding with Claude" |
| `showFileNames` | `false` | Show "Editing main.js" instead of "Editing a file" |
| `largeImage` | `"claude"` | Art asset key, or an `https://` image URL |
| `largeText` | `"Claude Code"` | Tooltip fallback when the model is unknown |
| `showBadges` | `true` | Small status badge on the logo |
| `showStats` | `true` | Rotate session stats into the top line |
| `showEffort` | `true` | Show the effort level, like `High effort` |
| `rotateSeconds` | `15` | How often the top line switches |
| `openWindowMinutes` | `120` | A project counts as open if it was active within this time |
| `memberListShows` | `"state"` | What the member list shows: `"name"`, `"state"` or `"details"` |
| `buttons` | repo link | Up to 2 `{ "label", "url" }` buttons (only others can see them) |
| `idleExitMinutes` | `30` | The daemon quits after this long with no activity |

## Privacy & security

- **What others can see:** your Discord status shows the **project folder name**, the model, the effort, counts and timers. It never shows prompts, code or file contents. Set `showProject: false` to hide folder names. File names stay hidden unless you turn on `showFileNames`.
- **Nothing leaves your machine** except the status sent to the local Discord app. There are no network calls, no telemetry and no dependencies.
- **Your Application ID is not a secret** (Discord shows it to anyone who sees your status), but it's kept in `~/.claude-discord-presence/config.json`, outside the repo.
- **The hook can't block Claude:** it always exits with code 0, even if something breaks.
- Session IDs are cleaned before they're used in file names, the daemon starts without a shell, and buttons only accept `http(s)` links.

## Uninstall
```bash
node src/install.js --uninstall
```

## Troubleshooting
- **Nothing shows:** check `~/.claude-discord-presence/daemon.log`. "Could not connect" means the Discord desktop app isn't running (the browser version has no IPC).
- **Wrong or missing model:** the model is read from the session transcript after the first reply, so it can be blank for a moment at the start.

## Tests
```bash
npm test
```

## License
MIT
