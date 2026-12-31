import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import { expect, it, onTestFinished } from 'vitest';

const cli = path.resolve('cli/builder/build.js');
const project = (entry = 'game.ts') => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'project-builder-'));
  onTestFinished(() => fs.removeSync(dir));
  const write = (file: string, content: string) => fs.outputFileSync(path.join(dir, file), content);
  const read = (file: string) => fs.readFileSync(path.join(dir, 'dist', file), 'utf8');
  const build = (...args: string[]) => execFileSync(process.execPath, [
    cli, '--project', '.', '--entry', entry, '-o', 'dist', '--platform', 'kuaishou', '--app', 'minigame', ...args
  ], { cwd: dir, stdio: 'pipe' });
  return { dir, write, read, build };
};

it('resolves linked packages from their installation and adapts their browser APIs', () => {
  const { dir, write, build } = project();
  write('package.json', '{"type":"module","dependencies":{"palette":"1","widget":"file:widget"}}');
  const store = 'node_modules/.pnpm/palette@1/node_modules';
  write(`${store}/palette/package.json`, '{"name":"palette","dependencies":{"color":"1"}}');
  write(`${store}/palette/index.js`, 'export { color } from "color";');
  write(`${store}/color/index.js`, 'export const color = "red";');
  write('widget/package.json', '{"name":"widget"}');
  write('widget/index.js', 'module.exports = window.innerWidth;');
  fs.ensureSymlinkSync(path.join(dir, store, 'palette'), path.join(dir, 'node_modules/palette'), 'junction');
  fs.ensureSymlinkSync(path.join(dir, 'widget'), path.join(dir, 'node_modules/widget'), 'junction');
  write('game.ts', 'import { color } from "palette"; import width from "widget"; console.log(color, width);');
  build();
  const init = 'globalThis.GameGlobal = { platformAdapter: { window: { innerWidth: 375 } } }; import("./game.js");';
  const result = execFileSync(process.execPath, ['-e', init], { cwd: path.join(dir, 'dist'), encoding: 'utf8' });
  expect(result.trim()).toBe('red 375');
});

it('fails the build when a package import cannot be resolved', () => {
  const { write, build } = project();
  write('package.json', '{}');
  write('game.ts', 'import "missing-dependency";');
  expect(() => build()).toThrow(/Cannot resolve "missing-dependency"/);
});

it('places nested game entries beside their configuration and keeps project-relative externals', () => {
  const { write, read, build } = project('src/game.ts');
  write('package.json', '{"dependencies":{"@galacean/example":"1"}}');
  write('node_modules/@galacean/example/package.json', '{"name":"@galacean/example","main":"browser.js"}');
  write('node_modules/@galacean/example/browser.js', 'export const version = 1;');
  write('game.json', '{"subpackages":[{"root":"level"}]}');
  write('src/game.ts', 'import { version } from "@galacean/example"; console.log(version);');
  write('src/level/game.ts', 'console.log("level");');
  build('--subpackages', 'src/level/game.ts');
  expect(read('game.js')).toContain('./dependencies/@galacean/example/browser.js');
  expect(read('level/game.js')).toContain('level');
});

it('bundles an installed dependency named like a Node builtin without --extraWASM', () => {
  const { dir, write, read, build } = project();
  write('package.json', '{"dependencies":{"events":"1"}}');
  write('node_modules/events/package.json', '{"name":"events","main":"index.js"}');
  write('node_modules/events/index.js', 'export const win = window;');
  write('game.ts', 'import "polyfill"; import { win } from "events"; console.log(win);');
  build();
  expect(read('game.js')).toContain('./dependencies/events/index.js');
  expect(read('dependencies/events/index.js')).toContain('platformAdapter');
  expect(read('polyfill.js')).toContain('platformAdapter');
  expect(fs.existsSync(path.join(dir, 'dist/public/wasmSubpackage'))).toBe(false);
});

it('resolves browser mappings and package subpaths before adapting dependencies', () => {
  const { write, read, build } = project();
  write('package.json', '{"dependencies":{"mapped":"1","store":"1","@galacean/example":"1"}}');
  write('node_modules/@galacean/example/package.json', '{"name":"@galacean/example","main":"browser.js"}');
  write('node_modules/@galacean/example/browser.js', 'export const version = 1;');
  write('node_modules/mapped/package.json', JSON.stringify({
    name: 'mapped', main: 'index.js', browser: { './node.js': './web.js' }
  }));
  write('node_modules/mapped/index.js', 'export { win } from "./node.js";');
  write('node_modules/mapped/web.js', `import { URL } from "./constants.js";
    export { URL } from "./constants.js"; export const win = { window, URL };`);
  write('node_modules/mapped/constants.js', 'export const URL = "local";');
  write('node_modules/store/package.json', JSON.stringify({
    name: 'store', main: 'index.js', exports: { './vanilla': './esm/store.js' }
  }));
  write('node_modules/store/index.js', 'throw new Error("unused root");');
  write('node_modules/store/esm/store.js', 'export const store = 5;');
  write('game.ts', 'import "./scripts/use";');
  write('scripts/use.ts', `import { version } from "@galacean/example";
    import { win } from "mapped"; import { store } from "store/vanilla"; console.log(version, win, store);`);
  build();
  expect(read('scripts/use.js')).toContain('../dependencies/@galacean/example/browser.js');
  expect(read('scripts/use.js')).toContain('../dependencies/store/esm/store.js');
  expect(read('dependencies/store/esm/store.js')).toContain('5');
  expect(read('dependencies/mapped/web.js')).toContain('GameGlobal.platformAdapter.window');
  expect(read('dependencies/mapped/web.js')).not.toContain('platformAdapter.URL');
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
