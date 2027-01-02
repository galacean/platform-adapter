import path from 'path';
import chalk from 'chalk';
import fs from 'fs';

import resolve from '@rollup/plugin-node-resolve';
import { BundleInfo, Platform, AppType } from './BundleInfo.js';
import { rootDir } from '../cli.js';
import { getScriptsFromPath, normalizePath } from '../utils/Utils.js';
import { pluginReplaceGalaceanLogic } from '../plugins/plugin-replace-engine.js';
import { pluginReplaceWebAPI } from '../plugins/plugin-replace-webapi.js';
import { pluginReplaceSIMDSupported } from '../plugins/plugin-replace-simd.js';
import ts from 'typescript';
import RebuildPlugin from '../plugins/plugin-rebuild-engine.js';
import { injectWASM } from '../plugins/plugin-inject-wasm.js';

import { globalDefinition, wasmDefinition, refWebAPI } from './API.js';

const matchGalaceanName = /@galacean\/([^\/]+)/;
const matchAdapterTarget = /^\/\/ @adapter-target (\S+)$/m;

export function getEngineBundle(file: string, platform: Platform, app: AppType, root: string, outputDir: string): BundleInfo {
  const entry = path.join(root, file);
  const bundleName = file.match(matchGalaceanName)?.[1];
  console.log(`Prepare ${bundleName} bundle info for ${chalk.green(platform)}.`);
  if (!fs.existsSync(entry)) {
    throw new Error(`Engine entry ${entry} not found.`);
  }

  const scriptsPath = path.join(rootDir, `src/platforms/${platform}/${app}/engine`);
  // A platform override replaces the entire common class override, including all its members.
  const dirs = app === 'minigame' && fs.existsSync(scriptsPath)
    ? [path.join(rootDir, 'src/common/minigame/engine'), scriptsPath]
    : [scriptsPath];
  const scripts = dirs.flatMap(dir => getScriptsFromPath(dir).map(file => path.join(dir, file)));
  const packageName = `@galacean/${bundleName}`;
  const uniqueBundleInfo: string[] = [];
  for (const script of scripts) {
    const source = fs.readFileSync(normalizePath(script), { encoding: 'utf-8' });
    // Every override names the Engine package it patches, so the rebuild plugin can require
    // that each override given to this bundle is actually found in it.
    const target = source.match(matchAdapterTarget)?.[1];
    if (!target) {
      throw new Error(`Adapter override '${script}' must declare '// @adapter-target <package>'.`);
    }
    if (target !== packageName) {
      continue;
    }
    uniqueBundleInfo.push(ts.transpileModule(
      source,
        {
          compilerOptions: {
            module: ts.ModuleKind.CommonJS
          }
        }
      ).outputText
    );
  }

  return {
    bundleName,
    entry,
    output: {
      file: path.join(outputDir, file),
      format: 'es',
    },
    platformName: platform,
    app,
    bundleType: 'GalaceanEngine',
    rollupPlugins: [
      resolve(),
      RebuildPlugin.getPlugins(uniqueBundleInfo, packageName),
      pluginReplaceGalaceanLogic(),
      pluginReplaceSIMDSupported(),
      pluginReplaceWebAPI(globalDefinition[platform], '.platformAdapter', ``, refWebAPI),
    ],
  };
}

export function getJSWASMLoaderBundle(file: string, platform: Platform, app: AppType, root: string, outputDir: string): BundleInfo {
  const entry = path.join(root, file);
  const bundleName = path.basename(file);
  console.log(`Prepare webassembly bundle info for ${chalk.green(platform)}.`);
  if (!fs.existsSync(entry)) {
    throw new Error(`JSWASMLoader entry ${entry} not found.`);
  }
  return {
    bundleName: bundleName,
    entry: entry,
    output: {
      file: path.join(outputDir, bundleName),
      format: 'es',
    },
    platformName: platform,
    app,
    bundleType: 'GalaceanEngine',
    rollupPlugins: [
      resolve(),
      injectWASM(wasmDefinition[platform], [bundleName]),
      pluginReplaceWebAPI(globalDefinition[platform], '.platformAdapter', ``, refWebAPI)
    ],
  };
}
