import { describe, expect, it } from 'vitest';
import { rollup } from 'rollup';
import ts from 'typescript';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import RebuildPlugin from '../plugins/plugin-rebuild-engine.js';
import { pluginReplaceSIMDSupported } from '../plugins/plugin-replace-simd.js';
import { pluginReplaceWebAPI } from '../plugins/plugin-replace-webapi.js';
import { globalDefinition, refWebAPI } from '../bundle/API.js';

const PLATFORMS = [
  { name: 'wechat', app: 'minigame' },
  { name: 'wechat', app: 'miniprogram' },
  { name: 'tiktok', app: 'minigame' },
] as const;

const COMMON_PRELUDE = `
var PhysXRuntimeMode = { Auto: 0, WebAssembly: 1, WebAssemblySIMD: 2 };
var SystemInfo = {
  _simdSupported: null,
  _detectSIMDSupported: function () {
    if (this._simdSupported === null) {
      this._simdSupported = WebAssembly.validate(new Uint8Array([0]));
    }
    return this._simdSupported;
  }
};
`;

const LOAD_RUNTIME_METHOD = `
  _proto._loadRuntime = function _loadRuntime(simd) {
    var scriptUrl = simd ? "physx.release.simd.js" : "physx.release.js";
    if (typeof document === "undefined") {
      return import(/* @vite-ignore */ scriptUrl).then(function (m) { return m.default(); });
    }
    return new Promise(function (resolve, reject) {
      var script = document.createElement("script");
      script.src = scriptUrl;
      script.onload = function () { resolve(globalThis.PHYSX()); };
      script.onerror = reject;
    });
  };
`;

const PHYSX_FIXTURES = {
  /** galacean/engine#3321 shape: _initialize delegates non-function sources to _loadRuntime(simd) and calls _init(physX, simd). */
  packaged3321: `${COMMON_PRELUDE}
var PhysXPhysics = /*#__PURE__*/ function () {
  function PhysXPhysics(runtimeMode, runtime) {
    if (runtimeMode === void 0) runtimeMode = PhysXRuntimeMode.Auto;
    this._initializePromise = null;
    this._runtimeMode = runtimeMode;
    this._runtimeSource = runtime;
    this.initCalls = [];
  }
  var _proto = PhysXPhysics.prototype;
  _proto.initialize = function initialize() {
    var _this = this;
    return this._initializePromise != null
      ? this._initializePromise
      : (this._initializePromise = this._initialize().catch(function (error) {
          _this._initializePromise = null;
          throw error;
        }));
  };
  _proto._initialize = function _initialize() {
    var _this = this;
    var source = this._runtimeSource;
    if (typeof source === "function") {
      return Promise.resolve(source()).then(function (physX) {
        _this._init(physX, _this._runtimeMode === PhysXRuntimeMode.WebAssemblySIMD);
      });
    }
    var mode = this._runtimeMode;
    var simd = mode === PhysXRuntimeMode.WebAssemblySIMD ||
      (mode === PhysXRuntimeMode.Auto && SystemInfo._detectSIMDSupported());
    return this._loadRuntime(simd).then(function (physX) {
      _this._init(physX, simd);
    });
  };
${LOAD_RUNTIME_METHOD}
  _proto._init = function _init(physX, simd) {
    this._physX = physX;
    this.initCalls.push({ physX: physX, simd: simd });
  };
  return PhysXPhysics;
}();
export { PhysXPhysics, SystemInfo, PhysXRuntimeMode };
`,
  /** galacean/engine#3195 shape: _initialize calls physX.createPhysicsRuntime() instead of _init(). */
  runtimeApi3195: `${COMMON_PRELUDE}
var PhysXPhysics = /*#__PURE__*/ function () {
  function PhysXPhysics(runtimeMode, runtime) {
    if (runtimeMode === void 0) runtimeMode = PhysXRuntimeMode.Auto;
    this._initializePromise = null;
    this._runtimeMode = runtimeMode;
    this._runtimeSource = runtime;
    this._runtime = null;
  }
  var _proto = PhysXPhysics.prototype;
  _proto.initialize = function initialize() {
    var _this = this;
    return this._initializePromise != null
      ? this._initializePromise
      : (this._initializePromise = this._initialize().catch(function (error) {
          _this._initializePromise = null;
          throw error;
        }));
  };
  _proto._initialize = function _initialize() {
    var _this = this;
    var source = this._runtimeSource;
    var physXPromise;
    if (typeof source === "function") {
      physXPromise = Promise.resolve(source());
    } else {
      var mode = this._runtimeMode;
      var simd = mode === PhysXRuntimeMode.WebAssemblySIMD ||
        (mode === PhysXRuntimeMode.Auto && SystemInfo._detectSIMDSupported());
      physXPromise = this._loadRuntime(simd);
    }
    return physXPromise.then(function (physX) {
      var runtime = physX.createPhysicsRuntime();
      if (!runtime) throw new Error("Failed to initialize the PhysX runtime.");
      _this._runtime = runtime;
      _this._physX = physX;
      _this._pxPhysics = runtime.getPhysics();
      _this._pxCooking = runtime.getCooking();
    });
  };
${LOAD_RUNTIME_METHOD}
  return PhysXPhysics;
}();
export { PhysXPhysics, SystemInfo, PhysXRuntimeMode };
`,
  /** Pre-#3321 Engine shape without _loadRuntime. */
  legacyPre3321: `
var PhysXPhysics = /*#__PURE__*/ function () {
  function PhysXPhysics() {}
  var _proto = PhysXPhysics.prototype;
  _proto.initialize = function initialize() { return Promise.resolve(); };
  return PhysXPhysics;
}();
export { PhysXPhysics };
`,
};

async function buildAdapted(
  platform: (typeof PLATFORMS)[number]['name'],
  app: (typeof PLATFORMS)[number]['app'],
  fixture: string,
): Promise<string> {
  const overridePath = path.resolve(`adapter/src/platforms/${platform}/${app}/engine/PhysXPhysics.ts`);
  const source = fs.readFileSync(overridePath, 'utf8');
  const transpiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'physx-adapter-'));
  try {
    const entry = path.join(dir, 'node_modules/@galacean/engine-physics-physx/dist/browser.js');
    fs.mkdirSync(path.dirname(entry), { recursive: true });
    fs.writeFileSync(entry, fixture);
    const bundle = await rollup({
      input: entry,
      plugins: [
        ...RebuildPlugin.getPlugins([transpiled], '@galacean/engine-physics-physx'),
        pluginReplaceSIMDSupported(),
        pluginReplaceWebAPI(globalDefinition[platform], '.platformAdapter', '', refWebAPI),
      ],
      onwarn() {},
    });
    const { output } = await bundle.generate({ format: 'cjs' });
    await bundle.close();
    return output[0].code;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function loadBundle(code: string, physxFactory: () => Promise<any>) {
  const exportsObj: any = {};
  const moduleObj = { exports: exportsObj };
  const GameGlobal = {
    platformAdapter: {
      window: {
        PHYSX: physxFactory,
      },
    },
  };
  vm.runInNewContext(code, { exports: exportsObj, module: moduleObj, GameGlobal, Promise, Uint8Array, Error });
  return moduleObj.exports;
}

describe('PhysXPhysics mini-game & miniprogram overrides', () => {
  for (const { name: platform, app } of PLATFORMS) {
    describe(`${platform}/${app}`, () => {
      it('adapts #3321 PhysXPhysics via _loadRuntime without dynamic import, script tags, or WebAssembly.validate', async () => {
        const code = await buildAdapted(platform, app, PHYSX_FIXTURES.packaged3321);
        expect(code).not.toContain('import(');
        expect(code).not.toContain('createElement');
        expect(code).not.toContain('WebAssembly.validate');
        expect(code).toContain('GameGlobal.platformAdapter.window.PHYSX()');

        let calls = 0;
        const fakePhysX = { id: 'physx-3321' };
        const { PhysXPhysics } = loadBundle(code, () => {
          calls++;
          return Promise.resolve(fakePhysX);
        });
        const physics = new PhysXPhysics();
        await Promise.all([physics.initialize(), physics.initialize()]);
        expect(calls).toBe(1);
        expect(physics._physX).toBe(fakePhysX);
        expect(physics.initCalls).toEqual([{ physX: fakePhysX, simd: false }]);
      });

      it('adapts #3195 PhysXPhysics cleanly with Engine-owned retry and custom loader bypass', async () => {
        const code = await buildAdapted(platform, app, PHYSX_FIXTURES.runtimeApi3195);
        expect(code).not.toContain('import(');
        expect(code).toContain('GameGlobal.platformAdapter.window.PHYSX()');

        let globalCalls = 0;
        const fakeRuntime = {
          getPhysics: () => ({ tag: 'pxPhysics' }),
          getCooking: () => ({ tag: 'pxCooking' }),
        };
        const fakePhysX = { createPhysicsRuntime: () => fakeRuntime };
        const { PhysXPhysics } = loadBundle(code, () => {
          globalCalls++;
          if (globalCalls === 1) return Promise.reject(new Error('subpackage load failed'));
          return Promise.resolve(fakePhysX);
        });

        const physics = new PhysXPhysics();
        await expect(physics.initialize()).rejects.toThrow('subpackage load failed');
        await physics.initialize();
        expect(globalCalls).toBe(2);
        expect(physics._runtime).toBe(fakeRuntime);
        expect(physics._pxPhysics).toEqual({ tag: 'pxPhysics' });
        expect(physics._pxCooking).toEqual({ tag: 'pxCooking' });

        let customCalls = 0;
        const customPhysics = new PhysXPhysics(0, () => {
          customCalls++;
          return Promise.resolve(fakePhysX);
        });
        await customPhysics.initialize();
        expect(customCalls).toBe(1);
        expect(globalCalls).toBe(2);
      });

      it('fails the build loudly on pre-#3321 Engine missing _loadRuntime', async () => {
        await expect(buildAdapted(platform, app, PHYSX_FIXTURES.legacyPre3321)).rejects.toThrow(
          /Adapter override 'PhysXPhysics\._loadRuntime' no longer exists/,
        );
      });
    });
  }

  it('points wasm-package.json physx assets to dist/libs/*', () => {
    const config = JSON.parse(fs.readFileSync(path.resolve('builder/config/wasm-package.json'), 'utf8'));
    expect(config.physx['@galacean/engine-physics-physx']).toEqual({
      wasmBinary: 'dist/libs/physx.release.wasm',
      loader: 'dist/libs/physx.release.js',
    });
  });
});
