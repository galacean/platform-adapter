import path from 'path';
import fs from 'fs-extra';

import Package from './Package.js';

const UMD_BUNDLES = ['dist/browser.js', 'dist/umd/browser.js'];

// Engine 2.0's UMD re-exports these packages. Its extensions still require them
// by their npm names, and KTX2 projects also install loader for its WASM files.
export const engineModules = new Set([
  '@galacean/engine-core',
  '@galacean/engine-math',
  '@galacean/engine-rhi-webgl',
  '@galacean/engine-loader',
]);

export function withEngineAliases(entries: { find: string, replacement: string }[]) {
  const engine = entries.find(entry => entry.find === '@galacean/engine');
  if (!engine) return entries;
  return entries.concat(Array.from(engineModules, find => ({ find, replacement: engine.replacement })));
}

/**
 * Pick the single self-contained script that is copied into the mini-game.
 * Engine and Toolkit ship their UMD bundles in different directories.
 * Engine's main entry imports sibling packages that are never copied.
 */
export function resolveDependencyScript(dependencyDir: string, packageInfo: Package): string | undefined {
  if (packageInfo.umd) {
    const bundle = UMD_BUNDLES.find(file => fs.pathExistsSync(path.join(dependencyDir, file)));
    if (bundle) return bundle;
    if (packageInfo.name.startsWith('@galacean/')) {
      throw new Error(`'${packageInfo.name}' declares umd but no bundle was found at ${UMD_BUNDLES.join(' or ')}.`);
    }
  }
  // A normal npm entry may need sibling files, browser mappings or conditional exports.
  // Leave its complete graph to the project resolver instead of copying just the entry.
  if (packageInfo.name.startsWith('@galacean/')) {
    const entry = packageInfo.browser ?? packageInfo.main;
    if (typeof entry === 'string') return entry;
  }
}
