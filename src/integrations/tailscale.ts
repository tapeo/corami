import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';

import { type ExecResult, type RunOptions, run } from '@/core/exec.ts';
import { loginAccounts, privilegedGroups } from '@/core/server-user.ts';
import type { TailnetPeer } from '@/core/setup-choices.ts';
import {
  type SshAccount,
  type SshExposure,
  type SshPolicy,
  sshExposure,
  sshPolicyFor,
} from '@/core/ssh-policy.ts';

export interface TailscaleStatus {
  installed: boolean;
  running: boolean;
  online: boolean;
  dnsName?: string | undefined;
  tailnetName?: string | undefined;
  ipv4?: string | undefined;
  ips: string[];
  loginName?: string | undefined;
}

const MACOS_CLI_PATHS = [
  '/usr/local/bin/tailscale',
  '/opt/homebrew/bin/tailscale',
  '/Applications/Tailscale.app/Contents/MacOS/tailscale',
];

export function tailscaleCliCandidates(platform: NodeJS.Platform): string[] {
  return platform === 'darwin' ? [...MACOS_CLI_PATHS] : [];
}

export function pickTailscaleCli(input: {
  platform: NodeJS.Platform;
  onPath?: string | undefined;
  exists: (path: string) => boolean;
}): string | undefined {
  if (input.onPath !== undefined && input.onPath !== '') {
    return input.onPath;
  }

  for (const candidate of tailscaleCliCandidates(input.platform)) {
    if (input.exists(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

export function tailscaleEnv(platform: NodeJS.Platform): Record<string, string> {
  return platform === 'darwin' ? { TAILSCALE_BE_CLI: '1' } : {};
}

interface ResolvedCli {
  command: string;
  env: Record<string, string>;
}

let resolvedCli: Promise<ResolvedCli> | undefined;

async function resolveCli(): Promise<ResolvedCli> {
  const onPath = await run('which', ['tailscale']);
  const command =
    pickTailscaleCli({
      platform: process.platform,
      onPath: onPath.ok ? onPath.stdout.trim() : undefined,
      exists: existsSync,
    }) ?? 'tailscale';

  return { command, env: tailscaleEnv(process.platform) };
}

export async function tailscale(args: string[], options: RunOptions = {}): Promise<ExecResult> {
  resolvedCli ??= resolveCli();
  const { command, env } = await resolvedCli;
  return run(command, args, { ...options, env: { ...options.env, ...env } });
}

export async function isInstalled(): Promise<boolean> {
  const result = await tailscale(['version']);
  return result.ok;
}

export async function status(): Promise<TailscaleStatus> {
  if (!(await isInstalled())) {
    return { installed: false, running: false, online: false, ips: [] };
  }

  const result = await tailscale(['status', '--json']);

  if (!result.ok) {
    return { installed: true, running: false, online: false, ips: [] };
  }

  const parsed = parseJson(result.stdout);

  if (parsed === undefined) {
    return { installed: true, running: false, online: false, ips: [] };
  }

  const self = parsed.Self;
  const dnsName = readString(self, 'DNSName');
  const online = readBoolean(self, 'Online');
  const tailnetName = readTailnetName(dnsName);

  return {
    installed: true,
    running: true,
    online,
    dnsName: normalizeDnsName(dnsName),
    tailnetName,
    ipv4: readFirstIpv4(self),
    ips: readIpAddresses(self),
    loginName: readSelfLogin(parsed),
  };
}

export async function peers(): Promise<TailnetPeer[]> {
  const result = await tailscale(['status', '--json']);

  return result.ok ? readPeers(parseJson(result.stdout)) : [];
}

export function readPeers(status: Record<string, unknown> | undefined): TailnetPeer[] {
  const peerMap = status?.Peer;

  if (!isRecord(peerMap)) {
    return [];
  }

  return Object.values(peerMap).map((peer) => ({
    dnsName: normalizeDnsName(readString(peer, 'DNSName')) ?? '',
    hostName: readString(peer, 'HostName') ?? '',
    os: readString(peer, 'OS') ?? '',
    online: readBoolean(peer, 'Online'),
  }));
}

export function readSelfLogin(status: Record<string, unknown> | undefined): string | undefined {
  const self = status?.Self;
  const users = status?.User;

  if (!isRecord(self) || !isRecord(users)) {
    return undefined;
  }

  const id = self.UserID;

  if (typeof id !== 'number' && typeof id !== 'string') {
    return undefined;
  }

  return readString(users[String(id)], 'LoginName');
}

export async function sshEnabled(): Promise<boolean | undefined> {
  const result = await tailscale(['debug', 'prefs']);

  if (!result.ok) {
    return undefined;
  }

  const prefs = parseJson(result.stdout);

  return prefs === undefined ? undefined : prefs.RunSSH === true;
}

export interface SshState {
  policy: SshPolicy | undefined;
  exposure: SshExposure;
}

export async function sshState(user: string): Promise<SshState | undefined> {
  if ((await sshEnabled()) !== true) {
    return undefined;
  }

  const result = await tailscale(['debug', 'netmap']);

  if (!result.ok) {
    return undefined;
  }

  const netmap = parseJson(result.stdout);

  if (netmap === undefined) {
    return undefined;
  }

  const now = new Date();

  return {
    policy: sshPolicyFor(netmap, user, now),
    exposure: sshExposure(netmap, user, await serverAccounts(), now),
  };
}

async function serverAccounts(): Promise<SshAccount[]> {
  const passwd = await readFile('/etc/passwd', 'utf8').catch(() => undefined);

  if (passwd === undefined) {
    return [];
  }

  return Promise.all(
    loginAccounts(passwd).map(async (name) => {
      const groups = await run('id', ['-nG', name]).catch(() => undefined);

      return { name, rootThrough: groups?.ok === true ? privilegedGroups(groups.stdout) : [] };
    }),
  );
}

export async function tailnetLogins(): Promise<string[]> {
  const result = await tailscale(['status', '--json']);

  return result.ok ? readLogins(parseJson(result.stdout)) : [];
}

export function readLogins(status: Record<string, unknown> | undefined): string[] {
  const users = status?.User;

  if (!isRecord(users)) {
    return [];
  }

  return Object.values(users)
    .map((user) => readString(user, 'LoginName'))
    .filter((login): login is string => login !== undefined && login !== '');
}

export async function up(options: { hostname?: string; ssh?: boolean } = {}): Promise<void> {
  const args = ['up'];

  if (options.ssh !== false) {
    args.push('--ssh');
  }

  if (options.hostname !== undefined) {
    args.push('--hostname', options.hostname);
  }

  await tailscale(args);
}

export async function setOperator(user: string): Promise<{ ok: boolean; detail: string }> {
  const result = await tailscale(['set', `--operator=${user}`]);
  const output = `${result.stderr}${result.stdout}`.trim();

  return {
    ok: result.ok,
    detail: output.split('\n').slice(0, 3).join(' '),
  };
}

export async function serveHttps(
  port: number,
  target = `http://127.0.0.1:${port}`,
): Promise<{ ok: boolean; detail: string }> {
  const result = await tailscale(['serve', '--bg', `--https=${port}`, target]);
  const output = `${result.stderr}${result.stdout}`.trim();

  return {
    ok: result.ok,
    detail: output
      .split('\n')
      .filter((line) => line.trim() !== '')
      .slice(0, 3)
      .join(' '),
  };
}

export async function serveOff(port: number): Promise<{ ok: boolean; detail: string }> {
  const result = await tailscale(['serve', `--https=${port}`, 'off']);

  return {
    ok: result.ok,
    detail: `${result.stderr}${result.stdout}`.trim(),
  };
}

export async function serveStatus(): Promise<Record<string, unknown> | undefined> {
  const result = await tailscale(['serve', 'status', '--json']);

  if (!result.ok) {
    return undefined;
  }

  return parseJson(result.stdout);
}

export interface ServeTarget {
  port: number;
  target: string;
}

export function servedTargets(status: Record<string, unknown> | undefined): ServeTarget[] {
  if (status === undefined) {
    return [];
  }

  const web = isRecord(status.Web) ? status.Web : {};
  const targets: ServeTarget[] = [];

  for (const [hostname, entry] of Object.entries(web)) {
    const port = publicPortOf(hostname);

    if (port === undefined || !isRecord(entry)) {
      continue;
    }

    const handlers = isRecord(entry.Handlers) ? entry.Handlers : {};
    const root = handlers['/'];

    if (!isRecord(root) || typeof root.Proxy !== 'string') {
      continue;
    }

    targets.push({ port, target: root.Proxy });
  }

  return targets.sort((left, right) => left.port - right.port);
}

function publicPortOf(hostname: string): number | undefined {
  const port = hostname.slice(hostname.lastIndexOf(':') + 1);
  return /^\d+$/.test(port) ? Number(port) : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseJson(text: string): Record<string, unknown> | undefined {
  try {
    const parsed: unknown = JSON.parse(text);

    if (typeof parsed !== 'object' || parsed === null) {
      return undefined;
    }

    return parsed as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

function readString(source: unknown, key: string): string | undefined {
  if (typeof source !== 'object' || source === null) {
    return undefined;
  }

  const value = (source as Record<string, unknown>)[key];
  return typeof value === 'string' ? value : undefined;
}

function readBoolean(source: unknown, key: string): boolean {
  if (typeof source !== 'object' || source === null) {
    return false;
  }

  return (source as Record<string, unknown>)[key] === true;
}

function readFirstIpv4(source: unknown): string | undefined {
  return readIpAddresses(source).find((address) => !address.includes(':'));
}

function readIpAddresses(source: unknown): string[] {
  if (typeof source !== 'object' || source === null) {
    return [];
  }

  const addresses = (source as Record<string, unknown>).TailscaleIPs;

  if (!Array.isArray(addresses)) {
    return [];
  }

  return addresses.filter((address): address is string => typeof address === 'string');
}

function normalizeDnsName(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  return value.replace(/\.$/, '');
}

function readTailnetName(dnsName: string | undefined): string | undefined {
  const normalized = normalizeDnsName(dnsName);

  if (normalized === undefined) {
    return undefined;
  }

  const parts = normalized.split('.');

  if (parts.length < 2) {
    return undefined;
  }

  return parts.slice(1).join('.');
}
