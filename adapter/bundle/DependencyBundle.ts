import fs from 'fs';
import path from 'path';
import chalk from 'chalk';

import resolve from '@rollup/plugin-node-resolve';
import { BundleInfo, Platform, AppType } from './BundleInfo.js';
import { pluginReplaceWebAPI } from '../plugins/plugin-replace-webapi.js';

import { globalDefinition, refWebAPI } from './API.js';

export function getDependencyBundle(file: string, platform: Platform, app: AppType, root: string, outputDir: string): BundleInfo {
  const entry = path.join(root, file);
  const bundleName = path.basename(file);
  console.log(`Prepare ${bundleName} bundle info for ${chalk.green(platform)}.`);
  if (!fs.existsSync(entry)) {
    throw new Error(`Dependency entry ${entry} not found.`);
  }
  return {
    bundleName: bundleName,
    entry: entry,
    output: {
      file: path.join(outputDir, file),
      format: 'es',
    },
    platformName: platform,
    app,
    bundleType: 'Dependency',
    rollupPlugins: [
      resolve(),
      pluginReplaceWebAPI(globalDefinition[platform], '.platformAdapter', ``, refWebAPI),
    ],
  };
}
