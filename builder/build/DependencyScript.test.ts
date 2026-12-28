import { describe, it, expect } from 'vitest';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import { resolveDependencyScript, withEngineAliases } from './DependencyScript.js';

function makePackage(files: string[]): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dependency-script-'));
  files.forEach(file => fs.outputFileSync(path.join(dir, file), ''));
  return dir;
}

describe('resolveDependencyScript', () => {
  it('routes compiler and loader imports to the same Engine without aliasing Shader', () => {
    const engine = { find: '@galacean/engine', replacement: '../../@galacean/engine/browser.js' };
    const aliases = new Map(withEngineAliases([engine]).map(entry => [entry.find, entry.replacement]));
    expect(aliases.get('@galacean/engine-core')).toBe(engine.replacement);
    expect(aliases.get('@galacean/engine-math')).toBe(engine.replacement);
    expect(aliases.get('@galacean/engine-loader')).toBe(engine.replacement);
    expect(aliases.has('@galacean/engine-shader')).toBe(false);
    expect(withEngineAliases([])).toEqual([]);
  });

  it('uses the UMD bundle of a package that declares umd (Engine 2.0 has no browser field)', () => {
    const dir = makePackage(['dist/browser.js', 'dist/main.js']);
    expect(resolveDependencyScript(dir, { name: '@galacean/engine', version: '2.0.0', main: 'dist/main.js', umd: 'Galacean' })).toBe('dist/browser.js');
  });

  it('finds the nested UMD bundle shipped by Toolkit 2.0', () => {
    const dir = makePackage(['dist/umd/browser.js', 'dist/es/index.js']);
    expect(resolveDependencyScript(dir, {
      name: '@galacean/engine-toolkit', version: '2.0.0-alpha.2', main: 'dist/umd/browser.js', umd: 'Galacean.Toolkit'
    })).toBe('dist/umd/browser.js');
  });

  it('fails when a Galacean package declares umd but has no UMD bundle', () => {
    const dir = makePackage(['dist/main.js']);
    expect(() => resolveDependencyScript(dir, { name: '@galacean/engine', version: '2.0.0', main: 'dist/main.js', umd: 'Galacean' })).toThrow(/dist\/browser\.js/);
  });

  it('only uses legacy single-file entries for Galacean packages', () => {
    const dir = makePackage([]);
    const pkg = { name: '@galacean/lib', version: '1.0.0', main: 'index.js' };
    expect(resolveDependencyScript(dir, { ...pkg, browser: 'browser.js' })).toBe('browser.js');
    expect(resolveDependencyScript(dir, pkg)).toBe('index.js');
    expect(resolveDependencyScript(dir, { ...pkg, name: 'lib' })).toBeUndefined();
  });
});
