import { describe, expect, test } from 'bun:test';

import {
  pickTailscaleCli,
  servedTargets,
  tailscaleCliCandidates,
  tailscaleEnv,
} from '@/integrations/tailscale.ts';

describe('servedTargets', () => {
  const status = {
    TCP: { '3000': { HTTPS: true }, '7420': { HTTPS: true } },
    Web: {
      'vps.tail1a2b3c.ts.net:3000': {
        Handlers: { '/': { Proxy: 'http://127.0.0.1:3000' } },
      },
      'vps.tail1a2b3c.ts.net:7420': {
        Handlers: { '/': { Proxy: 'http://127.0.0.1:7420' } },
      },
      'vps.tail1a2b3c.ts.net:4100': {
        Handlers: { '/': { Proxy: 'http://127.0.0.1:3001' } },
      },
    },
  };

  test('reads the port and the target of every rule', () => {
    expect(servedTargets(status)).toEqual([
      { port: 3000, target: 'http://127.0.0.1:3000' },
      { port: 4100, target: 'http://127.0.0.1:3001' },
      { port: 7420, target: 'http://127.0.0.1:7420' },
    ]);
  });

  test('answers nothing without a status', () => {
    expect(servedTargets(undefined)).toEqual([]);
    expect(servedTargets({})).toEqual([]);
  });

  test('ignores a rule that does not forward to a proxy', () => {
    const text = {
      Web: {
        'vps.tail1a2b3c.ts.net:4100': { Handlers: { '/': { Text: 'hello' } } },
        'vps.tail1a2b3c.ts.net:4101': { Handlers: {} },
      },
    };

    expect(servedTargets(text)).toEqual([]);
  });
});

describe('the tailscale command line', () => {
  test('on macOS it also looks where the app puts the binary and asks for the CLI mode', () => {
    expect(tailscaleCliCandidates('darwin')).toEqual([
      '/usr/local/bin/tailscale',
      '/opt/homebrew/bin/tailscale',
      '/Applications/Tailscale.app/Contents/MacOS/tailscale',
    ]);
    expect(tailscaleCliCandidates('linux')).toEqual([]);
    expect(tailscaleEnv('darwin')).toEqual({ TAILSCALE_BE_CLI: '1' });
    expect(tailscaleEnv('linux')).toEqual({});
  });

  test('the one on the PATH wins, then the first candidate that exists', () => {
    expect(
      pickTailscaleCli({
        platform: 'darwin',
        onPath: '/opt/custom/tailscale',
        exists: () => true,
      }),
    ).toBe('/opt/custom/tailscale');

    expect(
      pickTailscaleCli({
        platform: 'darwin',
        exists: (path) => path === '/Applications/Tailscale.app/Contents/MacOS/tailscale',
      }),
    ).toBe('/Applications/Tailscale.app/Contents/MacOS/tailscale');

    expect(
      pickTailscaleCli({
        platform: 'darwin',
        exists: (path) => path === '/opt/homebrew/bin/tailscale',
      }),
    ).toBe('/opt/homebrew/bin/tailscale');
  });

  test('nothing found leaves the name to the PATH', () => {
    expect(pickTailscaleCli({ platform: 'darwin', exists: () => false })).toBeUndefined();
    expect(pickTailscaleCli({ platform: 'linux', exists: () => true })).toBeUndefined();
  });
});
