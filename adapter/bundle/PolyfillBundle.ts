import fs from 'fs';
import path from 'path';
import chalk from 'chalk';

import resolve from '@rollup/plugin-node-resolve';
import commonjs from '@rollup/plugin-commonjs';
import { BundleInfo, Platform, AppType } from './BundleInfo.js';
import { rootDir } from '../cli.js';

export function getPolyfillBundle(platform: Platform, app: AppType, outputDir: string): BundleInfo {
  const entry = path.join(rootDir, 'src/platforms', platform, app, 'polyfill/index.js');
  const bundleName = 'polyfill';
  console.log(`Prepare polyfill bundle info for ${chalk.green(platform)}.`);
  if (!fs.existsSync(entry)) {
    throw new Error(`Polyfill entry ${entry} not found.`);
  }
  return {
    bundleName: bundleName,
    entry,
    output: {
      file: path.join(outputDir, 'polyfill.js'),
      format: 'es',
    },
    platformName: platform,
    app,
    bundleType: 'Adapter',
    rollupPlugins: [
      resolve(),
      commonjs()
    ],
  };
}
