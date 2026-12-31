import { describe, expect, test } from 'bun:test';

import { remoteLoginEnabled, sleepMinutes } from '@/integrations/macos.ts';

const DISABLED_SERVICES = [
  '\tdisabled services = {',
  '\t\t"com.apple.ftpd" => disabled',
  '\t\t"com.openssh.sshd" => enabled',
  '\t}',
].join('\n');

describe('Remote Login', () => {
  test('is on when launchd enables sshd or port 22 answers', () => {
    expect(remoteLoginEnabled(DISABLED_SERVICES, false)).toBe(true);
    expect(remoteLoginEnabled('', true)).toBe(true);
  });

  test('is off when sshd is disabled and nothing listens', () => {
    expect(remoteLoginEnabled('\t\t"com.openssh.sshd" => disabled\n', false)).toBe(false);
    expect(remoteLoginEnabled('\t\t"com.apple.ftpd" => enabled\n', false)).toBe(false);
    expect(remoteLoginEnabled('', false)).toBe(false);
  });
});

describe('automatic sleep', () => {
  test('reads the sleep minutes of pmset', () => {
    const output = [
      'System-wide power settings:',
      ' SleepDisabled\t\t1',
      'Currently in use:',
      ' sleep                10 (sleep prevented by powerd)',
      ' disksleep            10',
    ].join('\n');

    expect(sleepMinutes(output)).toBe(10);
    expect(sleepMinutes('Currently in use:\n sleep 0\n')).toBe(0);
    expect(sleepMinutes('Currently in use:\n disksleep 10\n')).toBeUndefined();
  });
});
