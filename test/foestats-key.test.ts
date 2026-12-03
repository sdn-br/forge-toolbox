import { describe, expect, it, vi } from 'vitest';
import { memoryKv } from '../src/content/core/kv';
import { FoestatsKey } from '../src/content/stores/foestats-key';
import { FOESTATS_API_KEY } from '../src/shared/foestats';
import { worldId } from '../src/shared/ids';
import type { FoestatsKeyCheck } from '../src/shared/model';

/** a made-up key, never a real one */
const KEY = 'fdb_test';

function setup(answer: FoestatsKeyCheck = 'valid') {
  const global = memoryKv();
  const check = vi.fn(async () => answer);
  const key = (world = worldId('de20')) => new FoestatsKey(world, global, check);
  return { global, check, key };
}

describe('foestats key', () => {
  it('is stored once for all profiles, outside their settings', async () => {
    const { global, key } = setup();
    const de20 = key(worldId('de20'));
    await de20.load();
    await de20.save(` ${KEY} `);

    const us1 = key(worldId('us1'));
    await us1.load();
    expect(us1.value).toBe(KEY);
    expect(await global.get(FOESTATS_API_KEY)).toBe(KEY);
    expect(await global.get('settings:de20:1')).toBeUndefined();
  });

  it('checks a new key once, telling the check while it runs and its result', async () => {
    let answer: (result: FoestatsKeyCheck) => void = () => {};
    const global = memoryKv();
    const check = vi.fn(() => new Promise<FoestatsKeyCheck>((resolve) => (answer = resolve)));
    const key = new FoestatsKey(worldId('de20'), global, check);
    await key.load();
    const seen: (string | undefined)[] = [];
    key.onChange(() => seen.push(key.status));

    await key.save(KEY);
    expect(key.status).toBe('checking');
    answer('invalid');
    await vi.waitFor(() => expect(key.status).toBe('invalid'));
    expect(check).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledWith(worldId('de20'));
    expect(seen).toEqual(['checking', 'invalid']);

    // the same key again is no new key
    await key.save(KEY);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('checks nothing for an empty field, which is no key', async () => {
    const { global, check, key } = setup();
    const k = key();
    await k.load();
    await k.save(KEY);
    await vi.waitFor(() => expect(k.status).toBe('valid'));
    await k.save('  ');
    expect(k.status).toBeUndefined();
    expect(k.value).toBe('');
    expect(await global.get(FOESTATS_API_KEY)).toBe('');
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('tells unreachable when the check fails', async () => {
    const global = memoryKv();
    const key = new FoestatsKey(worldId('de20'), global, async () => {
      throw new Error('service worker gone');
    });
    await key.load();
    await key.save(KEY);
    await vi.waitFor(() => expect(key.status).toBe('unreachable'));
  });
});
