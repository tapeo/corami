# Corami

![Corami: an always-on server runs the agent, with projects, previews and git, while macOS, iOS, Windows and Linux clients keep a full local copy in two-way sync. Close the lid whenever: no commit needed, every save is already on the server.](docs/assets/corami-header-synced-no-commit.png)

Coding agents need a machine that never sleeps. You need the code on the computer in front of you. Corami gives you both: the agent runs on an always-on server, a small Linux VPS or a Mac that stays on, and each of your computers keeps a real copy of the code on its own disk, synced with the server in both directions.

Corami is the host, not the agent: you install OpenCode, Claude Code, Codex or any other harness on the server.

## A day with Corami

1. At your desk, you give the agent a task. Its edits show up in the project folder on your Mac as it saves them. You follow them in your editor, and tests and Xcode run at local speed, with no remote filesystem.
2. The agent needs the iOS simulator: it runs `flutter run -d "iPhone 16"` on the Mac over SSH, after `corami sync flush` there, and the app builds in the synced copy on the Mac.
3. Time to leave: close the lid, no commit needed. Your last saves are already on the server, and the agent keeps working there.
4. On the train, you open the preview on your phone and keep talking to the agent: the Next.js dev server runs on the server, and `corami serve 3000` gave it a stable HTTPS address, so it can stay in your bookmarks.
5. Back at your desk, you open the lid: what the agent did while you were away syncs to the Mac by itself.
6. On another computer, `corami project add ~/dev/myapp --from-server --name myapp` brings the same files, uncommitted work included.

## Try it

You need a server (a small Linux VPS is fine, or a Mac that stays on and logged in), a [Tailscale](https://tailscale.com) account, free for personal use, and a laptop.

```bash
# on the server: as root on Linux, as your account on macOS
curl -fsSL https://github.com/tapeo/corami/releases/latest/download/install.sh | sh

# on the laptop, signed in to the same Tailscale account
curl -fsSL https://github.com/tapeo/corami/releases/latest/download/install.sh | sh

# copies the project to the server, which becomes the source of truth:
# the folder stays here, in sync with the copies on your other machines
corami project add ~/dev/myapp
```

The [quick start](docs/quickstart.md) goes through it step by step, then adds your agent and a preview you open from the phone.

## How it works

```
                 ┌─────────────── server (always on) ─────────────────────────┐
                 │ corami daemon · projects (source of truth) · previews        │
                 │ your agent                                                   │
                 └──────▲──────────────────▲────────────────────▲───────────────┘
                        │ Tailscale        │ SSH on the tailnet │
                        │ (HTTPS)          │ (Mutagen)          │
   phone ───────────────┘      macOS ──────┘       Linux/Windows┘
   browser: agent UI,           synced copy,         synced copy,
   previews                     builds (Xcode)       builds
```

- **One binary.** `corami` is the CLI on every machine and the daemon on the server.
- **Sync.** Files travel with [Mutagen](https://mutagen.io) over SSH on the tailnet: Tailscale SSH on Linux, Remote Login with a key on macOS. A conflict that cannot be solved without losing data is held and reported, never overwritten. Dependencies and build outputs (`node_modules`, `build`, `Pods`...) stay out of the sync and each machine regenerates them. Everything else syncs, keys and env files included: keeping a secret off the machines is a decision made in the project, not by Corami.
- **Private.** Nothing is on the public internet: the server, the agent and the previews are reachable only through your Tailscale network.
- **Builds on a client.** When only a client can do it (Xcode, a simulator, a phone on USB), the agent runs the command there over SSH, in the synced copy. What the agent may run is decided by the permissions of the harness.
- **Scriptable.** Every command takes `--json`, the default without a terminal.

## Status

Early: it works end to end on a real VPS with a macOS client. A Mac can be the server too: it runs the daemon as a LaunchAgent of your account, and after a reboot it comes back when someone logs in. Binaries and updates come from the [GitHub releases](https://github.com/tapeo/corami/releases), and `corami update` keeps every machine current.

## Documentation

- [Quick start](docs/quickstart.md): from nothing to an agent and a preview on your phone
- [Security](docs/security.md): what to keep in place, in order of weight
- [CLI reference](docs/cli.md)
- [Previews](docs/previews.md): a dev server with an HTTPS address
- [Builds](docs/builds.md): on the server, or on a client over SSH
- [Backup](docs/backup.md): what to save and how
- [Architecture](docs/architecture.md): how it is built
- [Internals](docs/internals.md): invariants the code relies on
- [Development](docs/development.md)
- [Ideas for v2](docs/v2/README.md)

## License

Corami is released under the [Functional Source License](https://fsl.software), version 1.1, with Apache 2.0 as the future license (FSL-1.1-ALv2), see [LICENSE](LICENSE). You can use, modify and share it for any purpose except offering a competing commercial product or service. Each version becomes Apache 2.0 two years after its release. Contributions are welcome under the terms in [CONTRIBUTING.md](CONTRIBUTING.md).
