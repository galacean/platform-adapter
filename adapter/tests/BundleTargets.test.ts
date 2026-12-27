import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';

it('emits only supported targets and gives each app its own output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adapter-targets-'));
  try {
    fs.writeFileSync(path.join(dir, 'dep.js'), 'export const win = window;');
    const build = (platform: string) => {
      const output = path.join(dir, platform);
      execFileSync(process.execPath, [
        'cli/adapter/build.js', '--root', dir, '--output', output, '--platform', platform, '--dependency', 'dep.js'
      ]);
      return fs.readdirSync(output, { recursive: true }).filter(file => String(file).endsWith('dep.js')).sort();
    };
    expect(build('kuaishou')).toEqual(['dep.js']);
    expect(build('wechat')).toEqual(['dist/wechat/minigame/dep.js', 'dist/wechat/miniprogram/dep.js']);
    expect(build('all')).toHaveLength(5);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
