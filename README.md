# Galacean Engine Multi-Platform Adaptation

Building the Galacean ecosystem to support adaption for mini-games, applets, and other multi-platform applications.

## Usage

### CLI

**Bundle the engine and polyfill** with `platform-adapter`. Install `@galacean/engine` and a matching
`@galacean/platform-adapter` release that lists your platform in `npx platform-adapter --help`.
Run this command from the project root to produce assets for an Alipay mini-game.

```shell
npx platform-adapter --platform alipay --app minigame --polyfill \
  --engine node_modules/@galacean/engine/dist/browser.js --output build/alipay
```

For PhysX, install the matching `@galacean/engine-physics-physx` package and include its engine bundle,
loader and binary. When assembling the game, put the binary in the `public/wasmSubpackage` subpackage.

```shell
npx platform-adapter --platform alipay --app minigame --polyfill --output build/alipay \
  --engine node_modules/@galacean/engine/dist/browser.js node_modules/@galacean/engine-physics-physx/dist/browser.js \
  --jsWASMLoader node_modules/@galacean/engine-physics-physx/libs/physx.release.js \
  --wasm node_modules/@galacean/engine-physics-physx/libs/physx.release.wasm
```

**Build an editor project** with `project-builder`. For an exported project, run `npm install` and
`npm run release` in the extracted directory to use its subpackage and WASM settings.
For a basic project, you can also invoke the builder directly.

```shell
npx project-builder --project . --entry game.ts -o dist --platform wechat --app minigame
```

For Alipay and Kuaishou mini-games, use `--app minigame` with `--platform alipay` or
`--platform kuaishou` in both tools. Include `game.json` and the platform project file
(`mini.project.json` for Alipay, `project.config.json` for Kuaishou) in the game project.
Verify WebGL 2 on an Alipay device since the simulator may only expose WebGL 1.

<a id="CLI"></a>
### Description Of `CLI`

#### platform-adapter

- `--p`, `--polyfill`: Whether to bundle the polyfill, if using custom engine components, this option can be set to false.
- `--e`, `--engine`: The engine modules to bundle, specified as a list of engine module file paths, use a blank space to separate each path. If array is empty, the engine will not be bundled.
- `--w`, `--wasm`: WASM binary paths relative to the working directory.
- `--wl`, `--jsWASMLoader`: The wasm loader for the engine, use a blank space to separate each path. If array is empty, the jsWASMLoader will not be bundled.
- `--r`, `--root`: The root directory of the build, if not specified, the current working directory will be used.
- `--o`, `--output`: Defaults to the working directory. The CLI rejects a default output that would overwrite
  a declared input. Use a separate directory for reusable inputs. Only select in-place output explicitly
  (e.g. `--output .`) when working on disposable copies.
- `--dependency`: Dependency entry files relative to `--root`.
- `--platform`: Specify the platform to build, e.g. `wechat`. Default to `all` will build all platforms.
- `--app`: Specify the app to build, e.g. `minigame` and `miniprogram`. The default `all` builds only the apps supported by each platform.
  Engine and dependency paths are preserved under the output directory. For a shared dependency,
  set `--root` to a common parent and pass its relative path, for example `--dependency common/dep.js`.
  When building all platforms or multiple apps, JavaScript bundles go to `<output>/dist/<platform>/<app>/`.
  Use `--platform wechat --app minigame` to write just the WeChat mini-game bundles directly to `<output>`.
- `--sourcemap`: Enable sourcemap generation. Default to `false`.
- `--minify`: Enable minify generation. Default to `false`.

Keep the `@galacean/<package>/` segment in engine paths so the adapter can select the correct overrides.

#### project-builder

- `--project`: The project directory to build. Default to the current working directory.
- `--entry`: The entry file of the project. Default to the main field in package.json.
- `--subpackages`: The subpackage entries. Enable to add your own modules to the build process.
- `--assets`: The assets directory to copy. Default to the public directory in the project.
- `--o`, `--output`: The output directory for the build result. Default to the name field in package.json.
- `--p`, `--platform`: Specify the platform to build, e.g. `wechat`. Default to `wechat`.
- `--app`: Specify the app to build, e.g. `minigame` and `miniprogram`. Default to `minigame`.
- `--extraWASM`: Specify the extra wasm configuration for your build. [See more about extraWASM](#--extrawasm-parameter-reference)
- `--sourcemap`: Enable sourcemap generation. Default to `false`.
- `--minify`: Enable minify generation. Default to `false`.
- `--v`, `--visualizer`: Enable visualize build result. You can find them under the path of $project/.trash and remove them safely. Default to `false`.

### Standalone PhysX output

The Alipay PhysX example produces these files before deployment.

```text
build/alipay/
  polyfill.js
  node_modules/@galacean/engine/dist/browser.js
  node_modules/@galacean/engine-physics-physx/dist/browser.js
  physx.release.js
  alipay/minigame/physx.release.wasm
```

### Appendix
#### --extraWASM Parameter Reference

**Integrating Custom WASM Modules**

> Step 1: Configure WASM Module Paths

Create `wasm-config.json` at project root:

``` json
{
  "your-wasm-package": {
    "wasmBinary": "${workspace}/module.wasm",
    "loader": "${workspace}/loader.js"
  },
  "another-wasm-package": [
    {
      "wasmBinary": "${workspace}/another-module.wasm",
      "loader": "${workspace}/another-loader.js"
    }
  ]
}
```

> Step 2: Build with WASM Configuration

```shell
npx project-builder --extraWASM ./wasm-config.json
```
