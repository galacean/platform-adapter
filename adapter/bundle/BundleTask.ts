import * as fs from 'fs';
import path from 'path';
import { rootDir } from '../cli.js';
import { getOutputDir, getPlatformsFromPath } from '../utils/Utils.js';
import { rollup } from 'rollup';
import swc from '@rollup/plugin-swc';
import chalk from 'chalk';

import { BundleInfo, AppType, Platform, AppDefination } from './BundleInfo.js';
import { getPolyfillBundle } from "./PolyfillBundle.js";
import { getEngineBundle, getJSWASMLoaderBundle } from './EngineBundle.js';
import { getDependencyBundle } from './DependencyBundle.js';
import { compileTarget, lowersBigIntLiterals } from './API.js';
import { downlevelBigInt } from '../plugins/plugin-downlevel-bigint.js';

export interface BundleTaskSettings {
  polyfill: boolean,
  engine: string[],
  wasm: string[],
  jsWASMLoader: string[],
  root?: string,
  output?: string,
  outputDir?: string,
  dependency?: string[],
  platform?: Platform,
  app?: AppType,
  sourcemap?: boolean,
  minify?: boolean,
}

export type BundleTaskType = 'PlatformAdapter' | 'Engine' | 'Dependency';

export class BundleTask {
  public taskType: BundleTaskType;
  protected bundles: BundleInfo[];

  constructor(taskType: BundleTaskType, bundles: BundleInfo | BundleInfo[]) {
    this.taskType = taskType;
    Array.isArray(bundles) ? this.bundles = bundles : this.bundles = [bundles];
  }

  async createTask(params: { bundle: BundleInfo, bundleSettings: BundleTaskSettings }, resolved?: () => void) {
    const { bundle, bundleSettings } = params;
    await rollup({
      input: bundle.entry,
      plugins: [
        ...(bundle.rollupPlugins || []),
        swc({
          swc: {
            swcrc: false,
            jsc: {
              target: compileTarget[bundle.platformName],
              parser: {
                syntax: 'typescript',
                decorators: true,
              },
            },
            minify: !!bundleSettings.minify
          },
        }),
        lowersBigIntLiterals(bundle.platformName) && downlevelBigInt(),
      ],
      onwarn(warning) {
        if (warning.code === 'THIS_IS_UNDEFINED') return;
        console.warn(warning.message);
      }
    }).then(async (bundled) => {
      await bundled.write({
        sourcemap: !!bundleSettings.sourcemap,
        compact: !!bundleSettings.minify,
        ...bundle.output,
      });
      await bundled.close();
      resolved && resolved();
    }).catch((err) => {
      throw err;
    });
  }

  async run(settings: BundleTaskSettings) {
    console.log(chalk.magenta(`Start bundle ${this.taskType}.`));
    console.time(chalk.magenta(`Bundling ${this.taskType} complete, total time`));
    await Promise.all(this.bundles.map(async (bundle) => {
      let bundleName = bundle.bundleName;
      let bundleType = bundle.bundleType ?? 'Unknown';
      let platformName = bundle.platformName;
      let appType = bundle.app;
      console.log(chalk.blue(`Bundling [${bundleType}] for ${platformName}/${appType}: ${bundleName}`));
      console.time(chalk.blue(`Bundling [${bundleType}] for ${platformName}/${appType}: ${bundleName} complete, cost time`));
      return this.createTask({ bundle, bundleSettings: settings }, () => {
        console.timeEnd(chalk.blue(`Bundling [${bundleType}] for ${platformName}/${appType}: ${bundleName} complete, cost time`));
      });
    }));
    console.timeEnd(chalk.magenta(`Bundling ${this.taskType} complete, total time`));
  }
}

export default class BundleTaskFactory {
  static createBundleTask(settings: BundleTaskSettings): BundleTask[] {
    const { platform = 'all', app = 'all', root = '', output } = settings;
    const platformsDir = path.join(rootDir, 'src/platforms');
    const targets = getPlatformsFromPath(platformsDir)
      .filter(name => platform === 'all' || name === platform)
      .flatMap(name => AppDefination
        .filter(type => (app === 'all' || type === app) && fs.existsSync(path.join(platformsDir, name, type)))
        .map(type => ({ platform: name as Platform, app: type })));
    if (!targets.length) throw new Error(`Unsupported adapter target: ${platform}/${app}`);

    // The project builder consumes a flat, single-target output. Multiple apps must never write the same file.
    const separate = platform === 'all' || targets.length > 1;
    const base = getOutputDir(output);
    const tasks: BundleTask[] = [];
    for (const { platform, app } of targets) {
      const dir = separate ? path.join(base, 'dist', platform, app) : base;
      if (settings.polyfill) {
        tasks.push(new BundleTask('PlatformAdapter', getPolyfillBundle(platform, app, dir)));
      }
      for (const wasm of settings.wasm ?? []) {
        const destination = separate ? dir : path.join(base, platform, app);
        fs.mkdirSync(destination, { recursive: true });
        fs.copyFileSync(wasm, path.join(destination, path.basename(wasm)));
      }
      const engines = (settings.engine ?? []).map(file => getEngineBundle(file, platform, app, root, dir));
      const loaders = (settings.jsWASMLoader ?? []).map(file => getJSWASMLoaderBundle(file, platform, app, root, dir));
      const dependencies = (settings.dependency ?? []).map(file => getDependencyBundle(file, platform, app, root, dir));
      if (engines.length) tasks.push(new BundleTask('Engine', engines));
      if (loaders.length) tasks.push(new BundleTask('Engine', loaders));
      if (dependencies.length) tasks.push(new BundleTask('Dependency', dependencies));
    }
    return tasks;
  }
}
