import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, it, onTestFinished } from 'vitest';

it('protects inputs before writing unless the caller explicitly selects in-place adaptation', () => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'adapter-input-'));
  onTestFinished(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const source = 'export const win = window;';
  const entry = path.join(cwd, 'dep.js');
  fs.writeFileSync(entry, source);
  fs.writeFileSync(path.join(cwd, 'test.wasm'), 'binary');
  const run = (...args: string[]) => execFileSync(process.execPath, [
    path.resolve('cli/adapter/build.js'), '--platform', 'kuaishou', '--dependency', './dep.js', ...args
  ], { cwd, stdio: 'pipe' });

  expect(() => run('--wasm', 'test.wasm')).toThrow(/--output/);
  const alias = path.join(cwd, 'alias');
  fs.symlinkSync(cwd, alias, 'junction');
  expect(() => run('--root', alias, '--wasm', 'test.wasm')).toThrow(/--output/);
  expect(fs.readFileSync(entry, 'utf8')).toBe(source);
  expect(fs.existsSync(path.join(cwd, 'kuaishou'))).toBe(false);
  run('--output', '.');
  expect(fs.readFileSync(entry, 'utf8')).toContain('GameGlobal.platformAdapter.window');
});

it('emits only supported targets and gives each app its own output', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adapter-targets-'));
  try {
    fs.writeFileSync(path.join(dir, 'dep.js'), 'export const win = window;');
    const build = (platform: string, root = dir, files = ['dep.js']) => {
      const output = path.join(dir, platform);
      execFileSync(process.execPath, [
        'cli/adapter/build.js', '--root', root, '--output', output, '--platform', platform, '--dependency', ...files
      ], { stdio: 'pipe' });
      return fs.readdirSync(output, { recursive: true }).filter(file => String(file).endsWith('dep.js')).sort();
    };
    const app = path.join(dir, 'packages/app');
    fs.mkdirSync(app, { recursive: true });
    expect(() => build('all', app, ['../../dep.js'])).toThrow(/--root/);
    expect(() => build('all', dir, ['dep.js', './dep.js'])).toThrow(/Duplicate output/);
    expect(fs.existsSync(path.join(dir, 'all'))).toBe(false);
    expect(build('kuaishou')).toEqual(['dep.js']);
    expect(build('wechat')).toEqual(['minigame', 'miniprogram'].map(app => path.join('dist', 'wechat', app, 'dep.js')));
    expect(build('all')).toHaveLength(5);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
