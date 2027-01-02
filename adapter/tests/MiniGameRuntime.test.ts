import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import vm from 'node:vm';
import AlipayXHR from '../src/platforms/alipay/minigame/polyfill/XMLHttpRequest';
import KuaishouXHR from '../src/platforms/kuaishou/minigame/polyfill/XMLHttpRequest';
import EventTarget from '../src/common/polyfill/EventTarget';
import { URL } from '../src/common/polyfill/URL';
import WechatXHR from '../src/platforms/wechat/minigame/polyfill/XMLHttpRequest';
import TiktokXHR from '../src/platforms/tiktok/minigame/polyfill/XMLHttpRequest';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each([
  ['wx', WechatXHR],
  ['tt', TiktokXHR],
  ['my', AlipayXHR],
  ['ks', KuaishouXHR]
] as const)('%s mini-game XHR', (api, XHR) => {
  function setup() {
    const abort = vi.fn(() => calls[0].fail({ errMsg: 'request:fail abort' }));
    const calls = [];
    vi.stubGlobal(api, {
      request(options) { calls.push(options); return { abort }; },
      getFileSystemManager: () => ({ readFile(options) { calls.push(options); } })
    });
    const xhr = new XHR();
    xhr.open('GET', 'https://example.com/texture');
    xhr.onload = vi.fn();
    xhr.onabort = vi.fn();
    xhr.onerror = vi.fn();
    xhr.ontimeout = vi.fn();
    xhr.onloadend = vi.fn();
    return { xhr, calls, abort };
  }

  it('cancels the task once and ignores stale callbacks after reuse', () => {
    const { xhr, calls, abort } = setup();
    const states: number[] = [];
    xhr.onreadystatechange = () => states.push(xhr.readyState);
    xhr.onabort.mockImplementation(xhr.onreadystatechange);
    xhr.onloadend.mockImplementation(xhr.onreadystatechange);
    xhr.send();
    xhr.abort();
    xhr.abort();
    expect(abort).toHaveBeenCalledOnce();
    expect(states).toEqual([4, 4, 4]);
    expect(xhr.readyState).toBe(0);
    xhr.open('GET', 'https://example.com/next');
    xhr.send();
    calls[0].success({ data: 'late' });
    calls[1].success({ data: 'new' });
    expect(xhr.response).toBe('new');
    expect(xhr.onload).toHaveBeenCalledOnce();
    expect(xhr.onloadend).toHaveBeenCalledTimes(2);
    expect(xhr.onerror).not.toHaveBeenCalled();
  });

  it('preserves a request completed inside onabort and silently resets it on a later abort', () => {
    const { xhr } = setup();
    xhr.abort();
    expect(xhr.readyState).toBe(XHR.OPENED);
    xhr.onabort = () => {
      xhr.open('GET', 'data:text/plain,new');
      xhr.send();
    };
    xhr.send();
    xhr.abort();
    expect(xhr).toMatchObject({ readyState: 4, status: 200, response: 'new' });
    xhr.abort();
    expect(xhr).toMatchObject({ readyState: 0, status: 0, response: null, responseText: null });
    expect(xhr.onloadend).toHaveBeenCalledTimes(2);
  });

  it('forwards timeout and settles once if the platform ignores it', () => {
    vi.useFakeTimers();
    const { xhr, calls, abort } = setup();
    xhr.timeout = 20;
    xhr.send();
    expect(calls[0].timeout).toBe(20);
    vi.advanceTimersByTime(20);
    calls[0].success({ data: 'late' });
    expect(abort).toHaveBeenCalledOnce();
    expect(xhr.ontimeout).toHaveBeenCalledOnce();
    expect(xhr.readyState).toBe(XHR.DONE);
    expect(xhr.onabort).not.toHaveBeenCalled();
    expect(xhr.onload).not.toHaveBeenCalled();
    expect(xhr.onloadend).toHaveBeenCalledOnce();
  });

  it('reports a domain error even if the URL contains timeout', () => {
    const { xhr, calls } = setup();
    const url = 'https://example.com/config.json?timeout=5000';
    const errMsg = `request:fail url not in domain list, url == ${url}`;
    xhr.open('GET', url);
    xhr.send();
    calls[0].fail(api === 'tt' ? { errNo: 21100, errMsg } : { errMsg });
    expect(xhr.onerror).toHaveBeenCalledWith(errMsg);
    expect(xhr.ontimeout).not.toHaveBeenCalled();
  });

  it('clears the fallback timer on native timeout', () => {
    vi.useFakeTimers();
    const { xhr, calls, abort } = setup();
    xhr.timeout = 20;
    xhr.send();
    calls[0].fail(api === 'my' ? { error: 13, errorMessage: '请求超时' } : { errMsg: 'request:fail timeout' });
    expect(vi.getTimerCount()).toBe(0);
    expect(xhr.ontimeout).toHaveBeenCalledOnce();
    expect(abort).not.toHaveBeenCalled();
  });

  it.each(['123', 'false', '{"id":1}', { id: '123' }])('decodes remote JSON %j exactly once', (value) => {
    const { xhr, calls } = setup();
    xhr.responseType = 'json';
    xhr.send();
    const body = JSON.stringify(value);
    calls[0].success({ data: calls[0].dataType === 'json' ? JSON.parse(body) : body });
    expect(xhr.response).toEqual(value);
  });

  it.each([['<html>', null], ['\uFEFF{"ok":1}', { ok: 1 }], ['"{bad}"', '{bad}']])(
    'decodes JSON %j like a browser', (body, expected) => {
      const { xhr, calls } = setup();
      xhr.responseType = 'json';
      xhr.send();
      calls[0].success({ data: body });
      expect(xhr.response).toEqual(expected);
    }
  );

  it('treats a missing file as an error even if its path contains abort', () => {
    const { xhr, calls } = setup();
    xhr.open('GET', 'public/AbortDialog/data.json');
    xhr.send();
    calls[0].fail({ errMsg: 'readFile:fail no such file public/AbortDialog/data.json' });
    expect(xhr.onerror).toHaveBeenCalledOnce();
    expect(xhr.onabort).not.toHaveBeenCalled();
  });

  it('can abort from the headers callback', () => {
    const { xhr, calls } = setup();
    xhr.onreadystatechange = () => {
      if (xhr.readyState === XHR.HEADERS_RECEIVED) xhr.abort();
    };
    xhr.send();
    calls[0].success({ data: 'late', header: { etag: 'old' } });
    expect(xhr.status).toBe(0);
    expect(xhr.getAllResponseHeaders()).toBe('');
    expect(xhr.onload).not.toHaveBeenCalled();
    expect(xhr.onabort).toHaveBeenCalledOnce();
    expect(xhr.onloadend).toHaveBeenCalledOnce();
  });

  it('does not complete a request replaced during loading', () => {
    const { xhr, calls } = setup();
    xhr.onreadystatechange = () => {
      if (xhr.readyState !== XHR.LOADING) return;
      xhr.onreadystatechange = null;
      xhr.open('GET', 'next.json');
      xhr.send();
      calls[1].success({ data: 'new' });
    };
    xhr.send();
    calls[0].success({ data: 'old' });
    expect(xhr.response).toBe('new');
    expect(xhr.onload).toHaveBeenCalledOnce();
  });

  it('keeps local binary data without a responseText copy', () => {
    const { xhr, calls } = setup();
    const data = new ArrayBuffer(1024);
    xhr.open('GET', 'public/model.bin');
    xhr.responseType = 'arraybuffer';
    xhr.send();
    calls[0].success({ data });
    expect(xhr.response).toBe(data);
    expect(xhr.responseText).toBe('');
  });
});

it('resolves hosts without a path and keeps the query out of the authority', () => {
  expect(new URL('https://api.example.com').href).toBe('https://api.example.com/');
  const url = new URL('https://api.example.com?next=https://example.com/');
  expect(url.host).toBe('api.example.com');
  expect(url.href).toBe('https://api.example.com/?next=https://example.com/');
  expect(new URL('data', 'https://api.example.com').href).toBe('https://api.example.com/data');
  expect(new URL('data', 'file:///dir/game.js?next=/other/').href).toBe('file:///dir/data');
});

it('can dispatch on a mixed-in event target before any listener is registered', () => {
  const target = Object.create(EventTarget.prototype);
  const listener = vi.fn();
  target.dispatchEvent({ type: 'visibilitychange' });
  target.removeEventListener('visibilitychange', listener);
  target.addEventListener('visibilitychange', listener);
  target.dispatchEvent({ type: 'visibilitychange' });
  expect(listener).toHaveBeenCalledOnce();
});

it('shares a Basis attempt, propagates failure and retries without a worker pool', async () => {
  const basis = vi.fn().mockRejectedValueOnce(new Error('invalid WASM'))
    .mockResolvedValue({ initializeBasis() {}, KTX2File: Object });
  const code = (file: string) => fs.readFileSync('adapter/src/common/minigame/engine/' + file + '.ts', 'utf8');
  // Overrides patch existing prototypes in the engine bundle.
  class AbstractTranscoder {}
  class BinomialLLCTranscoder extends AbstractTranscoder {
    declare init: () => Promise<void>;
    declare destroy: () => void;
  }
  vm.runInNewContext([
    code('BinomialLLCWorkerCode'), 'var init = _init();',
    code('AbstractTranscoder'), code('BinomialLLCTranscoder')
  ].join('\n'), { window: { BASIS: basis }, AbstractTranscoder, BinomialLLCTranscoder });
  const transcoder = new BinomialLLCTranscoder();
  const first = transcoder.init();
  expect(transcoder.init()).toBe(first);
  await expect(first).rejects.toThrow('invalid WASM');
  await transcoder.init();
  expect(basis).toHaveBeenCalledTimes(2);
  expect(() => transcoder.destroy()).not.toThrow();
});
