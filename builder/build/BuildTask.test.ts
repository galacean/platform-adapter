import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import { expect, it, onTestFinished } from 'vitest';

const cli = path.resolve('cli/builder/build.js');
const project = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'project-builder-'));
  onTestFinished(() => fs.removeSync(dir));
  const write = (file: string, content: string) => fs.outputFileSync(path.join(dir, file), content);
  const read = (file: string) => fs.readFileSync(path.join(dir, 'dist', file), 'utf8');
  const build = (...args: string[]) => execFileSync(process.execPath, [
    cli, '--project', '.', '--entry', 'game.ts', '-o', 'dist', '--platform', 'kuaishou', '--app', 'minigame', ...args
  ], { cwd: dir });
  return { dir, write, read, build };
};

it('adapts regular dependencies and polyfill without --extraWASM', () => {
  const { dir, write, read, build } = project();
  write('package.json', '{"dependencies":{"dep":"1"}}');
  write('node_modules/dep/package.json', '{"name":"dep","main":"index.js"}');
  write('node_modules/dep/index.js', 'export const win = window;');
  write('game.ts', 'import "polyfill"; import { win } from "dep"; console.log(win);');
  build();
  expect(read('game.js')).toContain('./dependencies/dep/index.js');
  expect(read('dependencies/dep/index.js')).toContain('platformAdapter');
  expect(read('polyfill.js')).toContain('platformAdapter');
  expect(fs.existsSync(path.join(dir, 'dist/public/wasmSubpackage'))).toBe(false);
});

it('only externalizes the platform modules and configured WASM loader', () => {
  const { write, read, build } = project();
  write('package.json', '{}');
  const scripts = ['polyfill', 'polyfill.extra', 'polyfill/Start', 'codec.release', 'codec.release.utility', 'codecXrelease'];
  for (const name of scripts) write(`scripts/${name}.ts`, `console.log("${name}");`);
  write('scripts/register.ts', `import "../polyfill.js"; import "../lib/codec.release.js";
    ${scripts.map(name => `import "./${name}";`).join('\n')}
    console.log("registered");`);
  write('game.ts', 'import "polyfill"; import "./codec.release"; import "./scripts/register";');
  write('lib/codec.release.js', 'console.log(window);');
  write('lib/codec.release.wasm', 'binary');
  write('wasm.json', '{"codec":{"loader":"lib/codec.release.js","wasmBinary":"lib/codec.release.wasm"}}');
  build('--extraWASM', 'wasm.json');
  for (const name of scripts) expect(read(`scripts/${name}.js`)).toContain(name);
  expect(read('scripts/register.js')).toContain('../codec.release.js');
  expect(read('scripts/register.js')).toContain('../polyfill.js');
  expect(read('game.js')).toContain('./codec.release');
  expect(read('codec.release.js')).toContain('platformAdapter');
});
