import { run } from '@/core/exec.ts';

const SSH_SERVICE = '"com.openssh.sshd"';

export function remoteLoginEnabled(disabledServices: string, portOpen: boolean): boolean {
  if (portOpen) {
    return true;
  }

  const pattern = new RegExp(`${SSH_SERVICE}\\s*=>\\s*(?:enabled|true)`);
  return pattern.test(disabledServices);
}

export async function remoteLogin(): Promise<boolean> {
  const [listing, probe] = await Promise.all([
    run('launchctl', ['print-disabled', 'system']),
    run('nc', ['-z', '-G', '1', '127.0.0.1', '22'], { timeoutMs: 3000 }),
  ]);

  return remoteLoginEnabled(listing.ok ? listing.stdout : '', probe.ok);
}

export function sleepMinutes(pmsetOutput: string): number | undefined {
  const match = /^[ \t]*sleep[ \t]+(\d+)/m.exec(pmsetOutput);
  return match === null ? undefined : Number(match[1]);
}

export async function systemSleepMinutes(): Promise<number | undefined> {
  const result = await run('pmset', ['-g']);
  return result.ok ? sleepMinutes(result.stdout) : undefined;
}
