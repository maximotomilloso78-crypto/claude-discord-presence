# claude-discord-presence

Show what **Claude Code** is doing as your **Discord Rich Presence**: the project you're in, the model, a live status and a session timer.

```
Playing ClaudeCode
Working on my-game
Currently Editing a file · Using Opus 5.5
16:20 elapsed
```

The status updates live as Claude works:

| Claude Code is… | Discord shows |
|---|---|
| reading your prompt / between steps | `Currently Thinking` |
| editing or writing files | `Currently Editing a file` |
| reading files | `Currently Reading a file` |
| running a shell command | `Currently Running a command` |
| searching the code | `Currently Searching the code` |
| searching or reading the web | `Currently Browsing the web` |
| running sub-agents | `Currently Running sub-agents` |
| waiting for your answer | `Currently Waiting for you` |
| finished its turn | `Idle` |

With several sessions open, it shows the most recently active one and a party count, like `(1 of 3)`.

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
3. For the icon: under **Rich Presence → Art Assets**, upload [`assets/icon.png`](assets/icon.png) (or any image) and name it `claude`.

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
| `largeText` | `"Claude Code"` | Tooltip on the image |
| `idleExitMinutes` | `30` | The daemon quits after this long with no activity |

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
