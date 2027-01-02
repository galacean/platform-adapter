import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';

function buildPlatformPolyfill(platform: 'kuaishou' | 'alipay'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `polyfill-test-${platform}-`));
  try {
    execFileSync(process.execPath, [
      'cli/adapter/build.js', '--polyfill', '--platform', platform, '--app', 'minigame', '--output', dir
    ]);
    return fs.readFileSync(path.join(dir, 'polyfill.js'), 'utf8');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function verifyPointers(adapter: any, handlers: Record<string, Array<(e: any) => void>>) {
  const events = [];
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerleave']) {
    adapter.canvas.addEventListener(type, (e) => events.push([e.type, e.pointerId, e.button, e.buttons]));
  }
  const first = Object.freeze({ identifier: 11, clientX: 10, clientY: 20 });
  const second = Object.freeze({ identifier: 12, clientX: 12, clientY: 22 });
  const send = (name: string, changedTouches, touches) => {
    for (const cb of handlers[name]) cb({ changedTouches, touches });
  };
  send('start', [first, second], [first, second]);
  send('move', [second], [first, second]);
  send('end', [first], [second]);
  send('cancel', [second], []);
  expect(events).toEqual([
    ['pointerdown', 11, 0, 1], ['pointerdown', 12, 0, 1], ['pointermove', 12, -1, 1],
    ['pointerup', 11, 0, 0], ['pointerleave', 11, -1, 0],
    ['pointercancel', 12, -1, 0], ['pointerleave', 12, -1, 0]
  ]);
}

describe('Kuaishou & Alipay compiled polyfill VM verification', () => {
  it('runs Kuaishou polyfill.js cleanly with ks.* (without wx)', async () => {
    const code = buildPlatformPolyfill('kuaishou');

    const touchHandlers: Record<string, Array<(e: any) => void>> = {};
    const storage = new Map<string, any>();
    const fakeWasm = { instantiate: async () => ({}) };

    const ksMock: any = {
      getSystemInfoSync: () => ({
        screenWidth: 390,
        screenHeight: 844,
        pixelRatio: 3,
        system: 'Android 14',
        platform: 'android',
        language: 'zh_CN',
        version: '12.0.0',
      }),
      createCanvas: () => ({
        width: 390,
        height: 844,
        getContext: () => ({ fillRect() {}, measureText: () => ({ width: 10 }) }),
      }),
      createImage: () => ({ width: 4, height: 4 }),
      createInnerAudioContext: () => ({
        onCanplay() {},
        onPlay() {},
        onPause() {},
        onEnded() {},
        onError() {},
      }),
      createWebAudioContext: () => ({
        decodeAudioData(buf: ArrayBuffer, ok?: (v: any) => void) {
          if (ok) ok({ duration: 0.25, buf });
        },
        createGain() {
          return { gain: { value: 1 }, connect() {} };
        },
      }),
      getStorageInfoSync: () => ({ keys: Array.from(storage.keys()) }),
      getStorageSync: (k: string) => storage.get(k) ?? '',
      setStorageSync: (k: string, v: any) => {
        storage.set(k, v);
      },
      removeStorageSync: (k: string) => {
        storage.delete(k);
      },
      clearStorageSync: () => storage.clear(),
      getFileSystemManager: () => ({
        readFile(opts: any) {
          opts.success({ data: new Uint8Array([1, 2, 3, 4]).buffer, statusCode: 200, header: {} });
        },
      }),
      request(opts: any) {
        opts.success({ data: { ok: true, url: opts.url }, statusCode: 200, header: {} });
        return { abort() {} };
      },
      onTouchStart: (cb: (e: any) => void) => (touchHandlers.start ??= []).push(cb),
      onTouchMove: (cb: (e: any) => void) => (touchHandlers.move ??= []).push(cb),
      onTouchEnd: (cb: (e: any) => void) => (touchHandlers.end ??= []).push(cb),
      onTouchCancel: (cb: (e: any) => void) => (touchHandlers.cancel ??= []).push(cb),
    };

    const GameGlobal: any = {
      setTimeout,
      setInterval,
      clearTimeout,
      clearInterval,
      requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
      cancelAnimationFrame: (id: any) => clearTimeout(id),
      WebAssembly: fakeWasm,
    };

    const sandbox: any = {
      GameGlobal,
      globalThis: undefined,
      ks: ksMock,
      WebAssembly: fakeWasm,
      setTimeout,
      setInterval,
      clearTimeout,
      clearInterval,
      console,
      Uint8Array,
      ArrayBuffer,
      TextDecoder,
      Promise,
      Error,
      TypeError,
      Object,
      Array,
      Math,
      Date,
      RegExp,
      JSON,
      Map,
      WeakMap,
      Set,
    };
    sandbox.globalThis = sandbox;

    // Wrap script body in an IIFE like mini-game CommonJS require("./polyfill.js") so top-level
    // `function AudioContext` stays module-scoped and does not collide with globalThis.AudioContext.
    vm.runInNewContext(`(function () {\n${code}\n})();`, sandbox);

    const adapter = GameGlobal.platformAdapter;
    expect(adapter).toBeTruthy();
    expect(GameGlobal.__isAdapterInjected).toBe(true);
    expect(GameGlobal.KSWebAssembly).toBe(fakeWasm);
    expect(adapter.window.devicePixelRatio).toBe(3);
    expect(new adapter.URL(adapter.window.location.href).href).toBe('file:///game.js');
    expect(adapter.window.navigator.userAgent).toContain('KuaishouMiniGame');
    expect(adapter.window.navigator.userAgent).not.toContain('MicroMessenger');
    expect(typeof adapter.performance.now()).toBe('number');
    const canvas = new adapter.window.OffscreenCanvas(64, 32);
    expect([canvas.width, canvas.height]).toEqual([64, 32]);
    expect(canvas.getContext()).toBeTruthy();

    adapter.window.localStorage.setItem('k', 'v1');
    expect(adapter.window.localStorage.getItem('k')).toBe('v1');
    expect(adapter.window.localStorage.length).toBe(1);
    expect(adapter.window.localStorage.key(0)).toBe('k');

    const img = adapter.document.createElement('img');
    let imgLoaded = false;
    img.addEventListener('load', () => {
      imgLoaded = true;
    });
    img.onload();
    expect(imgLoaded).toBe(true);

    expect(adapter.document.createElement('audio').canPlayType('audio/wav')).toBe('maybe');

    const ctx = new adapter.window.AudioContext();
    const decoded = await ctx.decodeAudioData(new ArrayBuffer(8));
    expect(decoded.duration).toBe(0.25);
    const gainNode = ctx.createGain();
    expect(typeof gainNode.gain.setValueAtTime).toBe('function');
    gainNode.gain.setValueAtTime(0.4, 0);
    expect(gainNode.gain.value).toBe(0.4);

    // XHR remote & local
    await new Promise<void>((resolve, reject) => {
      const req = new adapter.window.XMLHttpRequest();
      req.open('GET', 'https://example.com/info.json');
      req.responseType = 'json';
      req.onload = () => {
        try {
          expect(req.response.ok).toBe(true);
          resolve();
        } catch (err) {
          reject(err);
        }
      };
      req.onerror = reject;
      req.send();
    });

    await new Promise<void>((resolve, reject) => {
      const req = new adapter.window.XMLHttpRequest();
      req.open('GET', 'public/conformance/data.bin');
      req.responseType = 'arraybuffer';
      req.onload = () => {
        try {
          expect(new Uint8Array(req.response)).toEqual(new Uint8Array([1, 2, 3, 4]));
          resolve();
        } catch (err) {
          reject(err);
        }
      };
      req.onerror = reject;
      req.send();
    });

    const touches: TouchEvent[] = [];
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      adapter.canvas.addEventListener(type, (e) => touches.push(e));
    }
    verifyPointers(adapter, touchHandlers);
    for (const handlers of Object.values(touchHandlers)) expect(handlers).toHaveLength(1);
    const ids = (list: TouchList) => Array.from(list, touch => {
      expect(touch.target).toBe(adapter.canvas);
      return touch.identifier;
    });
    expect(touches.map(e => [e.type, ids(e.touches), ids(e.changedTouches)])).toEqual([
      ['touchstart', [11, 12], [11, 12]], ['touchmove', [11, 12], [12]],
      ['touchend', [12], [11]], ['touchcancel', [], [12]]
    ]);
  });

  it('runs Alipay polyfill.js cleanly with my.* (without GameGlobal or wx)', async () => {
    const code = buildPlatformPolyfill('alipay');

    const touchHandlers: Record<string, Array<(e: any) => void>> = {};
    const storage = new Map<string, any>();
    const requestCalls: any[] = [];
    const readFileCalls: string[] = [];
    let aborted = false;
    const fakeWasm = { instantiate: async () => ({}) };

    let audioMode: 'myCreate' | 'nativeCtor' | 'stub' = 'myCreate';
    const myMock: any = {
      getSystemInfoSync: () => ({
        screenWidth: 0,
        screenHeight: 0,
        windowWidth: 412,
        windowHeight: 915,
        pixelRatio: 2.5,
        system: 'iOS 17.0',
        platform: 'iOS',
        language: 'zh_CN',
        version: '10.5.0',
      }),
      createCanvas: () => ({
        width: 412,
        height: 915,
        getContext: () => ({ fillRect() {}, measureText: () => ({ width: 10 }) }),
      }),
      createImage: () => ({ width: 4, height: 4 }),
      createWebAudioContext: () => {
        if (audioMode !== 'myCreate') return undefined;
        return {
          decodeAudioData: async (buf: ArrayBuffer) => ({ duration: 0.3, byteLength: buf.byteLength }),
          createGain: () => ({ gain: { value: 1 }, connect() {} }),
        };
      },
      getStorageInfoSync: () => ({ keys: Array.from(storage.keys()) }),
      getStorageSync: (arg: any) => {
        expect(arg).toBeTypeOf('object');
        return storage.has(arg.key) ? { data: storage.get(arg.key) } : { data: undefined };
      },
      setStorageSync: (arg: any) => {
        expect(arg).toBeTypeOf('object');
        storage.set(arg.key, arg.data);
      },
      removeStorageSync: (arg: any) => {
        expect(arg).toBeTypeOf('object');
        storage.delete(arg.key);
      },
      clearStorageSync: () => storage.clear(),
      getFileSystemManager: () => ({
        readFile(opts: any) {
          readFileCalls.push(opts.filePath);
          opts.success({ data: new Uint8Array([9, 8, 7]).buffer, statusCode: 200, header: {} });
        },
      }),
      request(opts: any) {
        requestCalls.push(opts);
        const task = {
          abort() {
            aborted = true;
            opts.fail({ errorMessage: 'request abort' });
          },
        };
        if (opts.url.includes('/abort-me')) {
          return task;
        }
        opts.success({
          data: opts.dataType === 'arraybuffer' ? new Uint8Array([5, 6]).buffer : { ok: true, headers: opts.headers },
          status: 201,
          headers: { 'x-test': 'alipay' },
        });
        return task;
      },
      onTouchStart: (cb: (e: any) => void) => (touchHandlers.start ??= []).push(cb),
      onTouchMove: (cb: (e: any) => void) => (touchHandlers.move ??= []).push(cb),
      onTouchEnd: (cb: (e: any) => void) => (touchHandlers.end ??= []).push(cb),
      onTouchCancel: (cb: (e: any) => void) => (touchHandlers.cancel ??= []).push(cb),
    };

    const sandbox: any = {
      globalThis: undefined,
      my: myMock,
      WebAssembly: fakeWasm,
      setTimeout,
      setInterval,
      clearTimeout,
      clearInterval,
      requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
      cancelAnimationFrame: (id: any) => clearTimeout(id),
      console,
      Uint8Array,
      ArrayBuffer,
      TextDecoder,
      Promise,
      Error,
      TypeError,
      Object,
      Array,
      Math,
      Date,
      RegExp,
      JSON,
      Map,
      WeakMap,
      Set,
    };
    sandbox.globalThis = sandbox;

    // Wrap script body in an IIFE like mini-game CommonJS require("./polyfill.js") so top-level
    // `function AudioContext` stays module-scoped and does not collide with globalThis.AudioContext.
    vm.runInNewContext(`(function () {\n${code}\n})();`, sandbox);

    const adapter = sandbox.platformAdapter;
    expect(adapter).toBeTruthy();
    expect(sandbox.__isAdapterInjected).toBe(true);
    expect(sandbox.GameGlobal).toBeUndefined();
    expect(sandbox.MYWebAssembly).toBe(fakeWasm);
    expect(adapter.window.innerWidth).toBe(412);
    expect(adapter.window.innerHeight).toBe(915);
    expect(adapter.window.devicePixelRatio).toBe(2.5);
    expect(new adapter.URL(adapter.window.location.href).href).toBe('file:///game.js');
    expect(adapter.document.location).toBe(adapter.window.location);
    expect(adapter.location.hostname).toBe('alipay.com');
    expect(typeof adapter.performance.now()).toBe('number');

    const fallback = vi.fn();
    for (const hooks of [{ onCanPlay: vi.fn() }, { onCanplay: vi.fn() }, { onCanPlay: vi.fn(), onCanplay: fallback }]) {
      const context = { ...hooks, onPlay() {}, onPause() {}, onEnded() {}, onError() {} };
      myMock.createInnerAudioContext = () => context;
      const element = adapter.document.createElement('audio');
      const listener = vi.fn();
      element.addEventListener('canplay', listener);
      const subscribe = hooks.onCanPlay ?? hooks.onCanplay;
      expect(subscribe).toHaveBeenCalledTimes(1);
      expect(subscribe.mock.contexts[0]).toBe(context);
      subscribe.mock.calls[0][0]();
      expect(listener).toHaveBeenCalledTimes(1);
    }
    expect(fallback).not.toHaveBeenCalled();

    const audio = adapter.document.createElement('audio');
    expect(audio.canPlayType('audio/mp4; codecs="mp4a.40.2"')).toBe('probably');
    expect(audio.canPlayType('audio/mpeg')).toBe('probably');
    expect(audio.canPlayType('text/plain')).toBe('');
    expect(audio.canPlayType('')).toBe('');

    adapter.window.localStorage.setItem('score', 99);
    expect(adapter.window.localStorage.getItem('score')).toBe(99);
    expect(adapter.window.localStorage.length).toBe(1);
    adapter.window.localStorage.removeItem('score');
    expect(adapter.window.localStorage.length).toBe(0);

    // XHR remote with headers, res.status, res.headers
    await new Promise<void>((resolve, reject) => {
      const req = new adapter.window.XMLHttpRequest();
      req.open('POST', 'https://example.com/api');
      req.setRequestHeader('x-custom', '1');
      req.responseType = 'json';
      req.onload = () => {
        try {
          expect(req.status).toBe(201);
          expect(req.getResponseHeader('x-test')).toBe('alipay');
          expect(requestCalls[0].headers['x-custom']).toBe('1');
          expect(requestCalls[0].dataType).toBe('text');
          resolve();
        } catch (err) {
          reject(err);
        }
      };
      req.onerror = reject;
      req.send();
    });

    // XHR abort + errorMessage
    await new Promise<void>((resolve) => {
      const req = new adapter.window.XMLHttpRequest();
      req.open('GET', 'https://example.com/abort-me');
      req.onabort = () => {
        expect(aborted).toBe(true);
        resolve();
      };
      req.send();
      req.abort();
    });

    // XHR local virtual paths: relative, https://usr/, https://resource/, apfile://
    for (const localPath of ['public/a.bin', 'https://usr/b.bin', 'https://resource/c.bin', 'apfile://d.bin']) {
      await new Promise<void>((resolve, reject) => {
        const req = new adapter.window.XMLHttpRequest();
        req.open('GET', localPath);
        req.responseType = 'arraybuffer';
        req.onload = () => {
          try {
            expect(new Uint8Array(req.response)).toEqual(new Uint8Array([9, 8, 7]));
            resolve();
          } catch (err) {
            reject(err);
          }
        };
        req.onerror = reject;
        req.send();
      });
    }
    expect(readFileCalls).toEqual(['public/a.bin', 'https://usr/b.bin', 'https://resource/c.bin', 'apfile://d.bin']);

    // AudioContext modes: myCreate -> nativeCtor -> stub
    const ctx1 = new adapter.window.AudioContext();
    expect((await ctx1.decodeAudioData(new ArrayBuffer(12))).duration).toBe(0.3);
    const gain1 = ctx1.createGain();
    gain1.gain.setValueAtTime(0.7, 0);
    expect(gain1.gain.value).toBe(0.7);

    audioMode = 'nativeCtor';
    delete myMock.createWebAudioContext;
    sandbox.AudioContext = class NativeAudioCtx {
      state = 'running';
      decodeAudioData(_buf: ArrayBuffer, ok: (v: any) => void) {
        ok({ duration: 0.45 });
      }
      createGain() {
        return { gain: { value: 1 }, connect() {} };
      }
    };
    const ctx2 = new adapter.window.AudioContext();
    expect((await ctx2.decodeAudioData(new ArrayBuffer(8))).duration).toBe(0.45);

    audioMode = 'stub';
    delete sandbox.AudioContext;
    const ctx3 = new adapter.window.AudioContext();
    expect(ctx3.state).toBe('running');
    const gain3 = ctx3.createGain();
    gain3.gain.setValueAtTime(0.35, 0);
    expect(gain3.gain.value).toBe(0.35);
    await expect(ctx3.decodeAudioData(new ArrayBuffer(4))).rejects.toThrow(/not supported/i);

    const events: string[] = [];
    adapter.document.addEventListener('touchstart', (e: any) => events.push(e.type));
    verifyPointers(adapter, touchHandlers);
    expect(events).toEqual(['touchstart']);

    // FontLoader my.loadFont & my.loadFontFace fallback
    const fontSrc = fs.readFileSync(path.resolve('adapter/src/platforms/alipay/minigame/engine/FontLoader.ts'), 'utf8');
    class FakeLoader {}
    class FakeFontLoader extends FakeLoader {}
    const loadFontCalls: string[] = [];
    const loadFontFaceCalls: any[] = [];
    const downloadFile = vi.fn(({ success }) => success({ apFilePath: 'https://resource/cached.ttf' }));
    vm.runInNewContext(fontSrc, {
      FontLoader: FakeFontLoader,
      XMLHttpRequest: adapter.XMLHttpRequest,
      Loader: FakeLoader,
      AssetPromise: Promise,
      Utils: { resolveAbsoluteUrl: (_a: string, b: string) => b },
      Font: class {},
      _extends: Object.assign,
      setTimeout,
      Date,
      my: {
        downloadFile,
        loadFont: (p: string) => {
          loadFontCalls.push(p);
          return 'MyLoadedFamily';
        },
        createCanvas: () => ({
          getContext: () => ({
            font: '',
            measureText(s: string) {
              return { width: this.font.includes('MyLoadedFamily') ? s.length * 14 : s.length * 8 };
            },
          }),
        }),
      },
    });
    const localFonts = ['public/font.ttf', 'https://usr/a.ttf', 'https://resource/b.ttf'];
    for (const url of [...localFonts, 'https://resource.example.com/font.ttf']) {
      await expect((FakeFontLoader.prototype as any)._registerFont('TestFont', url)).resolves.toBe('MyLoadedFamily');
    }
    expect(downloadFile).toHaveBeenCalledTimes(1);
    expect(loadFontCalls).toEqual([...localFonts, 'https://resource/cached.ttf']);

    class FakeFontLoader2 extends FakeLoader {}
    vm.runInNewContext(fontSrc, {
      FontLoader: FakeFontLoader2,
      Loader: FakeLoader,
      AssetPromise: Promise,
      Utils: { resolveAbsoluteUrl: (_a: string, b: string) => b },
      Font: class {},
      _extends: Object.assign,
      setTimeout,
      Date,
      my: {
        loadFontFace: (opts: any) => {
          loadFontFaceCalls.push(opts);
          opts.success();
        },
      },
    });
    const family2 = await (FakeFontLoader2.prototype as any)._registerFont('RemoteFont', 'https://example.com/a.ttf');
    expect(family2).toBe('RemoteFont');
    expect(loadFontFaceCalls[0]).toMatchObject({
      family: 'RemoteFont',
      source: 'url("https://example.com/a.ttf")',
      global: true,
    });
  });
});
