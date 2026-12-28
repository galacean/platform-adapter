import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

describe.each([['wechat', 'wx'], ['tiktok', 'tt'], ['alipay', 'my'], ['kuaishou', 'ks']])('%s subpackage hook', (platform, api) => {
  function setup() {
    const loadSubpackage = vi.fn();
    const manager = {} as { _loadSubpackage(name: string, ready: () => void, fail: (error: Error) => void): void };
    vm.runInNewContext(
      fs.readFileSync(path.resolve(`adapter/src/platforms/${platform}/minigame/engine/ResourceManager.ts`), 'utf8'),
      { _proto: manager, [api]: { loadSubpackage } }
    );
    return { manager, loadSubpackage };
  }

  it('forwards the package name and signals when it is ready', () => {
    const { manager, loadSubpackage } = setup();
    const ready = vi.fn();
    manager._loadSubpackage('levels', ready, vi.fn());
    const [request] = loadSubpackage.mock.calls[0];
    expect(request.name).toBe('levels');
    expect(ready).not.toHaveBeenCalled();
    request.success();
    expect(ready).toHaveBeenCalledOnce();
  });

  const errorKeys = api === 'ks' ? ['errorMsg', 'errMsg', 'errorMessage'] : ['errMsg'];
  it.each(errorKeys)('includes the package name and %s in the rejection', (key) => {
    const { manager, loadSubpackage } = setup();
    const ready = vi.fn();
    const fail = vi.fn();
    manager._loadSubpackage('levels', ready, fail);
    loadSubpackage.mock.calls[0][0].fail({ [key]: 'missing' });
    expect(fail.mock.calls[0][0].message).toBe('load subpackage levels failed: missing');
    expect(ready).not.toHaveBeenCalled();
  });
});
