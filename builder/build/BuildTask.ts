import chalk from 'chalk';
import path from 'path';
import fs from 'fs-extra';
import { rollup, type Plugin, type PreRenderedChunk } from 'rollup';
import copy from 'rollup-plugin-copy';
import commonjs from '@rollup/plugin-commonjs';
import resolve from '@rollup/plugin-node-resolve';
import swc from '@rollup/plugin-swc';
import { transform } from '@swc/core';
import { visualizer } from 'rollup-plugin-visualizer';
import { execFile } from 'child_process';
import { promisify } from 'util';

import BuildSettings from './BuildSettings.js';
import { escapeGlob, getRelativePath, getSubDirRelativePath, loadPackageJson, normalizePath } from '../utils/Utils.js';
import { rootDir } from '../cli.js';
import Package from './Package.js';
import rebuildDependency from '../plugins/plugin-rebuild-dependency.js';
import { engineModules, resolveDependencyScript, withEngineAliases } from './DependencyScript.js';
import { compileTarget, globalDefinition, lowersBigIntLiterals, refWebAPI } from '../../adapter/bundle/API.js';
import { pluginReplaceWebAPI } from '../../adapter/plugins/plugin-replace-webapi.js';
import { downlevelBigInt } from '../../adapter/plugins/plugin-downlevel-bigint.js';

type BuildParams = {
  input: string[],
  copyAssets?: Array<{ src: string, dest: string }>,
  dependencies: Array<{ find: string, replacement: string }>,
}

const dependencyPath = 'dependencies';
const jsFile = (id: string) => id.replace(/\.[cm]?[jt]sx?$/, '') + '.js';

// Let the resolver follow symlinks to find each package's own dependencies. A
// workspace link can resolve outside node_modules and still needs npm transforms.
function linkedPackages({ project, dependencies = [] }: BuildSettings) {
  const modules = path.resolve(project, 'node_modules');
  return dependencies
    .map(dir => ({ root: normalizePath(fs.realpathSync(dir)) + '/', name: normalizePath(path.relative(modules, dir)) }))
    .filter(pkg => !pkg.root.includes('/node_modules/'));
}

// Resolve imports and emit files against the same layout. Root assets are
// copied by basename, but are not yet in the output during module resolution.
function gameLayout({ app, platform, project, entry, output, assets }: BuildSettings, input: string[]) {
  if (app !== 'minigame' || !entry || !/^game\.[jt]s$/.test(path.basename(entry))) return;
  const main = path.resolve(entry);
  const dir = path.dirname(main);
  const source = normalizePath(path.relative(project, dir));
  if (!source) return;
  const files = new Map(assets.filter(file => fs.existsSync(file)).map(file => [path.basename(file), file]));
  if (files.has('game.js')) return;
  const config = platform === 'alipay' ? 'mini.project.json' : 'project.config.json';
  const root = files.has(config) && loadPackageJson(files.get(config))?.miniprogramRoot;
  if (root && path.resolve(output, root) !== path.resolve(output)) return;
  const game = files.has('game.json') && loadPackageJson(files.get('game.json'));
  const packages: string[] = (game?.subpackages ?? game?.subPackages ?? [])
    .map(({ root }) => path.posix.normalize(root).replace(/\/$/, ''));
  const inPackage = (file: string) => packages.some(root => file === root || file.startsWith(root + '/'));
  // Rollup leaves delayed require("./boot/entry") calls intact. Move explicit
  // inputs with game.js unless the manifest specifies their original path.
  const prefix = source + '/';
  const relocated = new Set([main]);
  for (const file of input) {
    const id = path.resolve(file);
    const relative = normalizePath(path.relative(project, id));
    if (relative.startsWith(prefix) && !inPackage(jsFile(relative))) relocated.add(id);
  }
  const isRootEntry = (id: string) => relocated.has(id) && path.dirname(id) === dir;
  return { prefix, relocated, inPackage, isRootEntry };
}

function prebuiltModules(project: string, dependencies: BuildParams['dependencies']) {
  // CommonJS proxies resolve the prebuilt file a second time by absolute ID.
  const externals = new Map<string, string>();
  for (const { find, replacement } of withEngineAliases(dependencies)) {
    const id = path.resolve(project, dependencyPath, replacement);
    externals.set(find, id);
    externals.set(id, id);
  }
  return externals;
}

function platformModules({ project, wasm = [] }: BuildSettings, externals: Map<string, string>, isRootEntry?: (id: string) => boolean): Plugin {
  // The adapter writes each loader to the output root, even when its source lives elsewhere.
  const modules = new Map<string, string>();
  for (const loader of ['polyfill.js', ...wasm.map(item => item.loader)]) {
    const name = path.basename(loader);
    modules.set(name, name);
    modules.set(path.resolve(project, name), name);
    modules.set(path.resolve(project, loader), name);
  }
  const lookup = (id: string) => modules.get(id) ?? modules.get(id + '.js');
  return {
    name: 'platform-modules',
    async resolveId(source, importer) {
      if (!importer) return;
      // Only the exact package entry is a prebuilt file. Resolve subpaths through package exports.
      const bundle = externals.get(source);
      if (bundle) return { id: bundle, external: 'relative' };
      const id = source.startsWith('.') ? path.resolve(path.dirname(importer), source) : source;
      let name = lookup(id);
      if (!name && source.startsWith('./') && isRootEntry?.(importer)) {
        name = lookup(source.slice(2));
        if (name) {
          const local = await this.resolve(source, importer, { skipSelf: true });
          if (local) return local;
        }
      }
      if (!name) return;
      return path.isAbsolute(id)
        ? { id: path.resolve(project, name), external: 'relative' }
        : { id, external: true };
    }
  };
}

function parseDependencies(modules: string): Package | null {
  console.log(chalk.yellow(`Start parse engine module '${modules}'`));
  const packageJson = loadPackageJson(path.join(modules, 'package.json'));
  if (!packageJson) {
    return null;
  }
  return packageJson as Package;
}

class BuildTask {
  private _outputDependencyPath: string;

  constructor(private _buildSettings: BuildSettings) {
    this._outputDependencyPath = normalizePath(path.join(_buildSettings.output!, dependencyPath));
  }

  public async run(): Promise<void> {
    const buildSettings = this._buildSettings;

    if (fs.pathExistsSync(buildSettings.output)) {
      console.log(chalk.green(`Start clean output directory: ${buildSettings.output}`));
      fs.emptyDirSync(buildSettings.output);
    }

    let input: Array<string> = [];
    if (buildSettings.entry) {
      input.push(buildSettings.entry);
    }
    if (buildSettings.subpackages && buildSettings.subpackages.length > 0) {
      input.push(...buildSettings.subpackages);
    }
    input = input.map(entry => {
      return path.join(buildSettings.project!, getRelativePath(buildSettings.project!, entry));
    })
    .filter(path => {
      const exist = fs.pathExistsSync(path);
      if (!exist) {
        console.log(chalk.red(`Entry '${path}' does not exist.`));
      }
      return exist;
    });
    if (input.length === 0) {
      console.log(chalk.yellow('No entries found. Skipping build.'));
      return;
    }

    const copyAssets: Array<{ src: string, dest: string }> = [];
    if (buildSettings.assets && buildSettings.assets.length > 0) {
      copyAssets.push(...buildSettings.assets.map(asset => {
        const dest = path.join(buildSettings.output!, getRelativePath(buildSettings.project!, path.dirname(asset)));
        console.log(chalk.blue(`Copy assets '${asset}' to '${dest}'`));
        return { src: escapeGlob(asset), dest: buildSettings.output! };
      }));
    }

    const mappingDependencies: BuildParams['dependencies'] = [];
    const packages = (buildSettings.dependencies ?? []).map(dir => ({ dir, info: parseDependencies(dir) }));
    const hasEngine = packages.some(({ info }) => info?.name === '@galacean/engine');
    for (const { dir, info } of packages) {
      if (!info || (hasEngine && engineModules.has(info.name))) continue;
      const dependencyScript = resolveDependencyScript(dir, info);
      if (!dependencyScript) continue;
      const src = path.join(dir, dependencyScript);
      const dest = path.join(buildSettings.output!, dependencyPath, info.name);
      copyAssets.push({ src: escapeGlob(src), dest });
      console.log(chalk.blue(`Copy dependencies '${src}' to '${dest}'`));
      mappingDependencies.push({ find: info.name, replacement: path.join(info.name, path.basename(dependencyScript)) });
    }

    // Prepare webassembly files
    if (buildSettings.wasm && buildSettings.wasm.length > 0) {
      const wasmSubpackageDir = path.join(buildSettings.output!, 'public/wasmSubpackage');
      fs.ensureDirSync(wasmSubpackageDir);
      fs.ensureFileSync(path.join(wasmSubpackageDir, 'game.js'));
      buildSettings.wasm.forEach(_wasm => {
        let src = _wasm.wasmBinary;
        let dest = wasmSubpackageDir;
        console.log(chalk.blue(`Copy webassembly '${src}' to '${dest}'`));
        copyAssets.push({ src: escapeGlob(src), dest });

        src = _wasm.loader;
        dest = buildSettings.output!;
        console.log(chalk.blue(`Copy webassembly loader '${src}' to '${dest}'`));
        copyAssets.push({ src: escapeGlob(src), dest });
      });
    }

    const buildParams: BuildParams = {
      input,
      dependencies: mappingDependencies,
      copyAssets,
    };

    console.log(chalk.green(`Start build project`));

    console.time(chalk.magenta(`Bundle project complete, total time`));
    await this.buildProject(buildParams);
    console.timeEnd(chalk.magenta(`Bundle project complete, total time`));

    console.time(chalk.magenta(`Bundle dependencies complete, total time`));
    await this.buildDependencies(buildParams);
    console.timeEnd(chalk.magenta(`Bundle dependencies complete, total time`));

    console.time(chalk.magenta(`Adapt dependencies complete, total time`));
    await this.adaptDependencies(buildParams);
    console.timeEnd(chalk.magenta(`Adapt dependencies complete, total time`));

    console.log(chalk.green(`Build project complete.`));
  }

  /**
   * Build the project and its dependencies.
   * @param buildParams Build parameters containing the input files, copy assets, and external dependencies.
   * @returns 
   */
  private async buildProject(buildParams: BuildParams): Promise<void> {
    const buildSettings = this._buildSettings;
    const target = compileTarget[buildSettings.platform];
    const minify = !!buildSettings.minify;
    const links = linkedPackages(buildSettings);
    const npmModules = [/\/node_modules\//, ...links.map(({ root }) => escapeGlob(root) + '**')];
    const extensions = ['.js', '.ts', '.mjs', '.cjs'];
    const layout = gameLayout(buildSettings, buildParams.input);
    const externals = prebuiltModules(buildSettings.project, buildParams.dependencies);
    const fileName = ({ facadeModuleId, name }: PreRenderedChunk) => {
      // An entry has a facade. Other chunks are named by module ID below.
      const id = normalizePath(facadeModuleId ?? name);
      const file = jsFile(id);
      if (!path.isAbsolute(id)) return '_virtual/' + path.posix.basename(file);
      const relative = normalizePath(path.relative(buildSettings.project, file));
      // Strip the installation prefix, including pnpm's virtual store.
      const dependency = relative.split(/(?:^|\/)node_modules\//).pop();
      if (dependency !== relative) return dependencyPath + '/' + dependency;
      const link = links.find(({ root }) => id.startsWith(root));
      if (link) return path.posix.join(dependencyPath, link.name, file.slice(link.root.length));
      if (layout && relative.startsWith(layout.prefix)) {
        const local = relative.slice(layout.prefix.length);
        if (layout.relocated.has(facadeModuleId) || layout.inPackage(local)) return local;
      }
      return relative.startsWith('../') ? dependencyPath + '/' + path.posix.basename(file) : relative;
    };

    // npm feature probes can run before the game imports the polyfill.
    const host = globalDefinition[buildSettings.platform];
    const npmGlobal = `((typeof ${host} !== "undefined" && ${host}.platformAdapter) || globalThis)`;
    return rollup({
      input: buildParams.input,
      makeAbsoluteExternalsRelative: true,
      plugins: [
        platformModules(buildSettings, externals, layout?.isRootEntry),
        resolve({
          browser: true,
          preferBuiltins: false,
          extensions,
          allowExportsFolderMapping: true,
        }),
        commonjs({
          include: npmModules,
          // CommonJS runs before SWC, so only parse the resolver's JavaScript inputs here.
          extensions: extensions.filter(ext => ext.endsWith('js')),
          transformMixedEsModules: true,
          // Engine bundles expose named exports, so require() needs their namespace.
          esmExternals: id => externals.has(id),
          // Resolve prebuilt modules even inside try, but leave optional dependencies guarded.
          ignoreTryCatch: id => !externals.has(id),
        }),
        swc({
          swc: {
            swcrc: false,
            jsc: {
              target,
              parser: {
                syntax: 'typescript',
                decorators: true,
              },
            },
            minify
          },
        }),
        // plugin-swc skips virtual IDs, including the helpers generated by CommonJS.
        target !== 'esnext' && {
          name: 'lower-virtual-modules',
          renderChunk(code, chunk) {
            if (!chunk.moduleIds.some(id => id.includes('\0'))) return null;
            return transform(code, { swcrc: false, jsc: { target }, minify, sourceMaps: !!buildSettings.sourcemap });
          }
        },
        pluginReplaceWebAPI(npmGlobal, '', '', refWebAPI, npmModules),
        lowersBigIntLiterals(buildSettings.platform) && downlevelBigInt(),
        copy({
          targets: buildParams.copyAssets
        }),
        buildSettings.visualizer && visualizer({
          filename: path.join(buildSettings.project, '.trash', 'project.html'),
          template: 'treemap',
          gzipSize: true,
          open: true,
        })
      ],
      onwarn(warning) {
        if (warning.code === 'THIS_IS_UNDEFINED') return;
        if (warning.code === 'UNRESOLVED_IMPORT') {
          throw new Error(`Cannot resolve "${warning.exporter}" imported by "${warning.id}".`);
        }
        console.warn(warning.message);
      }
    })
    .then(async (bundled) => {
      await bundled.write({
        dir: buildSettings.output,
        format: 'es',
        sourcemap: !!buildSettings.sourcemap,
        // Give each included module its own file, but let Rollup materialize CommonJS
        // namespaces. preserveModules would expose the proxy's static exports only.
        manualChunks: (id, { getModuleInfo }) => getModuleInfo(id).isIncluded ? id : undefined,
        hoistTransitiveImports: false,
        paths: id => path.isAbsolute(id) ? normalizePath(path.relative(buildSettings.project, id)) : id,
        entryFileNames: fileName,
        chunkFileNames: fileName,
        exports: 'named',
        compact: minify,
      });
      await bundled.close();
    })
    .catch(err => {
      throw err;
    });
  }

  /**
   * Remap dependencies references to the output of the project.
   * @param buildParams Build parameters containing the dependencies to be remapped.
   */
  private async buildDependencies(buildParams: BuildParams): Promise<void> {
    if (!buildParams.dependencies || buildParams.dependencies.length === 0) {
      return;
    }
    const buildSettings = this._buildSettings;
    const outputDependencyPath = this._outputDependencyPath;
    const input = buildParams.dependencies.map(dependency => {
      const replacement = dependency.replacement;
      const inputFile = path.join(buildSettings.output!, dependencyPath, replacement);
      if (fs.pathExistsSync(inputFile)) {
        dependency.replacement = normalizePath(getSubDirRelativePath(outputDependencyPath, inputFile) + replacement);
        return inputFile;
      }
      return '';
    }).filter(p => p);
    if (input.length === 0) {
      console.warn(chalk.yellow('No dependency inputs found. Skip dependency rebundling.'));
      return;
    }
    return rollup({
      input,
      plugins: [
        rebuildDependency(withEngineAliases(buildParams.dependencies)),
        buildSettings.visualizer && visualizer({
          filename: path.join(buildSettings.project, '.trash', 'dependency.html'),
          template: 'treemap',
          gzipSize: true,
          open: true,
        })
      ],
      onwarn(warning) {
        if (warning.code === 'THIS_IS_UNDEFINED') return;
        console.warn(warning.message);
      }
    })
    .then(async (bundled) => {
      await bundled.write({
        dir: outputDependencyPath,
        format: 'es',
        sourcemap: !!buildSettings.sourcemap,
        preserveModules: true,
        preserveModulesRoot: outputDependencyPath,
        esModule: true,
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        compact: !!buildSettings.minify,
      });
      await bundled.close();
    })
    .catch(err => {
      throw err;
    });
  }

  /**
   * Adapt dependencies to the output of the project.
   * @param buildParams Build parameters containing the dependencies to be adapted.
   */
  private async adaptDependencies(buildParams: BuildParams) {
    const { _buildSettings } = this;
    const toAdaptPath = ({ find, replacement }: { find: string, replacement: string }) =>
      normalizePath(path.join(dependencyPath, find, path.basename(replacement)));
    const adaptEnginesArray = buildParams.dependencies
      .filter(({ find }) => find.includes('@galacean'))
      .map(toAdaptPath);
    const adaptDepsArray = buildParams.dependencies
      .filter(({ find }) => !find.includes('@galacean'))
      .map(toAdaptPath);
    const wasmLoaderArray = (_buildSettings.wasm ?? []).map(({ loader }) => path.basename(loader));
    console.log(chalk.green("Start adapt dependencies:"));
    if (adaptEnginesArray.length) {
      console.log(chalk.cyan("  Engines:"), adaptEnginesArray.join(' '));
    }
    if (adaptDepsArray.length) {
      console.log(chalk.cyan("  Dependencies:"), adaptDepsArray.join(' '));
    }
    if (wasmLoaderArray.length) {
      console.log(chalk.cyan("  WASM Loaders:"), wasmLoaderArray.join(' '));
    }

    const args = [
      '--polyfill', 'true',
      ...(adaptEnginesArray.length ? ['--engine', ...adaptEnginesArray] : []),
      ...(adaptDepsArray.length ? ['--dependency', ...adaptDepsArray] : []),
      ...(wasmLoaderArray.length ? ['--jsWASMLoader', ...wasmLoaderArray] : []),
      '--platform', _buildSettings.platform,
      '--app', _buildSettings.app,
      '--root', normalizePath(_buildSettings.output),
      '--output', normalizePath(_buildSettings.output),
      '--sourcemap', String(_buildSettings.sourcemap),
      '--minify', String(_buildSettings.minify),
    ];

    const adapterCliPath = path.resolve(rootDir, '../adapter/build.js');
    const result = await promisify(execFile)(process.execPath, [adapterCliPath, ...args]);

    if (result.stdout) {
      console.log(result.stdout);
    }
    if (result.stderr) {
      console.log(result.stderr);
    }
  }
}

export default BuildTask;
