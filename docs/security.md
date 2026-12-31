# Security

The tailnet is the boundary. Everything Corami publishes, the daemon, the previews and the agents, listens on a Tailscale address, and nothing listens on the public interface. The server is the machine that matters: it holds the projects, the keys and env files the sync carries, and a shell where the agent runs code.

The list below is in order of weight. Each item says what to do, why, and the line of `corami doctor` that follows it.

## A Mac as the server

A Mac server has no root account of the projects: the daemon, your agent and the git alignment service run as your own macOS account. **The agent therefore reaches your files, often the privileges of administrator (the `admin` group) and, once unlocked, your keychain.** `corami doctor` reports it in `server.privileges`.

- Use a Mac dedicated to the server, with a standard account (not an administrator), when you can: the separation of a Linux server, where the agent has its own unprivileged account, does not exist on macOS.
- Keep the projects in `~/projects`, the folder name of the projects of the server: Documents, Desktop and Downloads are protected by the privacy permissions of macOS, and a process that is not granted access there fails to read and write the synced files.
- Clients reach the Mac with Remote Login and a key in `~/.ssh/authorized_keys` of that account: there is no Tailscale SSH on a Mac server. The key opens the account of the Mac, with the same weight as the key of a build client below; `restrict` and `from=` narrow it the same way ([Commands on a client](#commands-on-a-client)). Remove the lines you no longer need.
- Keep `macos.remote_login` ok and the agent's reach acknowledged; the energy settings are yours (`macos.sleep` warns when the Mac can sleep).

## The SSH rules of the tailnet

This section is for a Linux server, where the clients enter with Tailscale SSH. On a Mac server the clients use Remote Login with a key ([A Mac as the server](#a-mac-as-the-server)).

Corami runs ssh in batch mode: `corami project add`, the sync and `corami setup client --step ssh` cannot stop to open a browser. With the default `check` action of a tailnet they stop at every expiry, 12 hours by default. The rule for the account of the projects has to say `accept`.

In the Tailscale admin console (Access controls), the `ssh` section holds:

```json
"ssh": [
  {
    "action": "accept",
    "src": ["autogroup:member"],
    "dst": ["autogroup:self"],
    "users": ["corami"]
  },
  {
    "action": "check",
    "src": ["autogroup:member"],
    "dst": ["autogroup:self"],
    "users": ["root"]
  }
]
```

- `corami` is the account that owns the projects, `corami` by default: `--user` at setup gives another name. Name that account instead of `autogroup:nonroot`. `autogroup:nonroot` lets in any account of the machine that is not root, the account the provider created included ([policy syntax](https://tailscale.com/kb/1337/policy-syntax)).
- `root` keeps the check. The account of the projects is the one the commands use, so the sync does not pass through root.
- `src` and `dst` leave the rule inside the devices of the owner: nobody else in the tailnet reaches this machine through it.

With `accept` the device becomes the credential: anyone on a device already signed in to the tailnet enters without a second factor at the moment of the connection. That is the trade: the sync works while the laptop is closed, and the protection moves to the devices themselves. Keep the screen lock and the disk encryption on, and see [Your Tailscale account](#your-tailscale-account).

Checks: `tailscale.ssh_policy` for the account of the projects, `tailscale.ssh_root` for root, `tailscale.ssh_accounts` for the other accounts.

## Other accounts on the server

A server from a provider usually comes with an account such as `ubuntu` or `debian`, in the `sudo` group. With the rule above it does not enter over Tailscale SSH, and its password never reaches the sync. If nothing uses it, remove it or disable its login. If it stays, it is one more way to root on the machine, and the agent does not need it.

On a Mac the account of the projects is your macOS account, and `admin` counts among the privileged groups in `id -nG`.

Checks: `tailscale.ssh_accounts` names every account the policy lets in without a check, with the groups that make it root. `server.privileges` says whether the account of the projects itself can become root: on Linux keep it unprivileged, so a wrong dependency or a wrong agent stays inside the home of that account; on macOS a Mac as the server above says why that separation is missing and what to do.

## People in your tailnet

Every port published with `tailscale serve` is reachable by everyone in the tailnet: the daemon checks the owner login, the previews and the agents do not. They are protected by the tailnet being yours and, for the agents, by their password.

With other people in the tailnet, restrict the server with an access rule that grants its ports to the owner only, from the same console. Grants and ACLs are in the [Tailscale documentation](https://tailscale.com/kb/1337/policy-syntax).

Check: `tailscale.people`.

## Your Tailscale account

With `accept` nothing asks for a second factor when a connection starts. The MFA of the identity provider that signs the tailnet in is the second factor that remains, and so is the list of devices allowed to sign in. Turn it on if it is not already.

## A device you lose

Remove the device from the tailnet in the [Tailscale console](https://login.tailscale.com/admin/machines). Once it is out, it no longer has an address in the tailnet, and the server refuses the connections the policy does not allow.

## Commands on a client

Corami opens no channel from the server to a client. A build on the Mac goes over SSH with a key of the server that you add to the Mac ([builds.md](builds.md#on-a-client-over-ssh)), and that key opens the account of the Mac to whatever runs on the server as the account that owns the projects, the agent included: a shell, `~/.ssh`, the files outside the projects, the keychain once unlocked.

The control belongs to the harness on the server, where it already decides which commands the agent runs. A rule on `ssh macbook *` allows everything on the Mac, because the shell of the Mac reads the whole command: allow a narrower rule only knowing that the quoting of the command can still carry a second one. A build also runs the files of the project, an Xcode build phase, a Podfile, a Gradle script, a build hook, whatever the rule says.

`authorized_keys` can narrow the key on the Mac: `restrict` turns off port, agent and X11 forwarding and the terminal (`restrict,pty` gives the terminal back to `ssh -t`), `from="<tailnet address of the server>"` refuses it from anywhere else. Add the key when you need the Mac, and remove the line when you do not.

A password typed in an `ssh -t` session goes from your terminal to the command over the encrypted ssh channel, and a keychain unlocked this way is locked again when the connection ends.

## Keys and env files

The sync carries the project folder as it is, keys and env files included, so that a build or a preview on the server has what the laptop has. Keeping a key off the machines is a decision made outside Corami: keep the key out of the folder, or inject it from a secret manager. See [quickstart.md](quickstart.md#3-your-first-project).

## Ports outside localhost

Corami starts no project process and publishes every preview with `tailscale serve` towards `127.0.0.1`. A service that listens on `0.0.0.0` or on the public interface of the server is reachable from outside the tailnet, and Docker publishes on `0.0.0.0` by default. The rules a dev server must follow are in [previews.md](previews.md#rules).

Check: `net.exposed_ports`.

## Everything at once

```bash
corami doctor
```

The list has no areas: it checks the machine and reports every item above with the remedy for each one.
