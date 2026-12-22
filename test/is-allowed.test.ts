import { Capacitor } from '@capacitor/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isAllowed } from '../src/live/is-allowed';

const canRecord = vi.hoisted(() => vi.fn());
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: vi.fn(), isPluginAvailable: vi.fn() },
  registerPlugin: () => ({ canRecord }),
}));

describe('isAllowed', () => {
  const query = vi.fn();
  beforeEach(() => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(true);
    vi.mocked(Capacitor.isPluginAvailable).mockReturnValue(true);
    query.mockResolvedValue({ state: 'prompt' });
    vi.stubGlobal('navigator', { permissions: { query } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('believes the system in an app, not the web view', async () => {
    canRecord.mockResolvedValueOnce({ status: 'GRANTED' });
    expect(await isAllowed()).toBe(true);
    canRecord.mockResolvedValueOnce({ status: 'NOT_GRANTED' });
    expect(await isAllowed()).toBe(false);
    canRecord.mockRejectedValueOnce('DEVICE_NOT_SUPPORTED');
    expect(await isAllowed()).toBe(false);
  });

  it('asks the web view of an app without the native part', async () => {
    vi.mocked(Capacitor.isPluginAvailable).mockReturnValue(false);
    query.mockResolvedValue({ state: 'granted' });
    expect(await isAllowed()).toBe(true);
  });

  it('asks the browser on the web, and counts what is unknown as asking', async () => {
    vi.mocked(Capacitor.isNativePlatform).mockReturnValue(false);
    query.mockResolvedValueOnce({ state: 'granted' });
    expect(await isAllowed()).toBe(true);
    query.mockRejectedValueOnce(new TypeError());
    expect(await isAllowed()).toBe(false);
  });
});
