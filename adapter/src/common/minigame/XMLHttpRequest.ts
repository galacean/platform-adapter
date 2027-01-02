import { Blob } from '../polyfill/Blob';
import TextDecoder from '../polyfill/TextDecoder';
import { decodeDataURL, isDataURL } from '../polyfill/utils/DataURL';

interface PendingRequest {
  task?: { abort?(): void };
  timer?: ReturnType<typeof setTimeout>;
}

export default class MiniGameXMLHttpRequest {
  static UNSENT = 0;
  static UNSEND = MiniGameXMLHttpRequest.UNSENT;
  static OPENED = 1;
  static HEADERS_RECEIVED = 2;
  static LOADING = 3;
  static DONE = 4;

  onabort = null;
  onerror = null;
  onload = null;
  onloadstart = null;
  onprogress = null;
  ontimeout = null;
  onloadend = null;
  onreadystatechange = null;
  readyState = 0;
  response = null;
  responseText = null;
  responseType: 'text' | 'arraybuffer' | 'blob' | 'json' = 'text';
  dataType = 'string';
  responseXML = null;
  status = 0;
  statusText = '';
  timeout = 0;
  upload = {};
  withCredentials = false;

  private method: string;
  private url: string;
  private headers: Record<string, string> = {};
  private responseHeaders: Record<string, string> = {};
  private pending?: PendingRequest;

  constructor(private readonly api: any) {}

  protected isLocalPath(url: string) {
    return !/^(http|https|ftp|wxfile):\/\//i.test(url);
  }

  protected requestOptions(header: Record<string, string>, dataType: string, responseType: string): Record<string, unknown> {
    return { header, dataType, responseType };
  }

  protected isTimeout(error: any, message: string) {
    // Native errors can echo the request URL, including a "timeout" query parameter.
    const reason = String(message).replace(/\b\w+:\/\/\S+/g, '');
    return /\b(?:timeout|timed out)\b/i.test(reason);
  }

  open(method: string, url: string) {
    if (this.pending) this.finish(this.pending, true);
    this.method = method;
    this.url = url;
    this.headers = { 'content-type': 'application/x-www-form-urlencoded' };
    this.resetResponse();
    this.changeState(MiniGameXMLHttpRequest.OPENED);
  }

  abort() {
    // open() replaces headers, even if an abort handler's new data URL already finished.
    const headers = this.headers;
    if (this.pending) this.fail(this.pending, 'abort', true);
    if (this.headers === headers && this.readyState === MiniGameXMLHttpRequest.DONE) {
      this.readyState = MiniGameXMLHttpRequest.UNSENT;
      this.resetResponse();
    }
  }

  private resetResponse() {
    this.responseHeaders = {};
    this.response = this.responseText = null;
    this.status = 0;
  }

  getAllResponseHeaders() {
    return Object.entries(this.responseHeaders).map(([name, value]) => name + ': ' + value).join('\n');
  }

  getResponseHeader(name: string) {
    return this.responseHeaders[name];
  }

  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }

  overrideMimeType() {}

  send(data = '') {
    if (this.readyState !== MiniGameXMLHttpRequest.OPENED || this.pending) {
      throw new Error("Failed to execute 'send' on 'XMLHttpRequest': The object's state must be OPENED.");
    }

    const { url, responseType, timeout } = this;
    const binary = responseType === 'arraybuffer' || responseType === 'blob';
    const json = responseType === 'json' || this.dataType === 'json';
    // Request raw text so the same decoder handles network, local and data URLs exactly once.
    const dataType = json ? 'string' : this.dataType;
    const request: PendingRequest = {};
    this.pending = request;

    const success = (res: any) => {
      if (this.pending !== request) return;
      request.task = undefined;
      this.status = res.statusCode ?? res.status ?? 200;
      this.responseHeaders = res.header || res.headers || {};
      // Handlers may abort or replace this request at either state.
      this.changeState(MiniGameXMLHttpRequest.HEADERS_RECEIVED);
      if (this.pending !== request) return;
      this.changeState(MiniGameXMLHttpRequest.LOADING);
      if (!this.finish(request)) return;

      let body = res.data;
      if (json && typeof body === 'string') {
        try {
          body = JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
        } catch {
          body = null;
        }
      } else if (!json && typeof body !== 'string' && !(body instanceof ArrayBuffer)) {
        body = JSON.stringify(body);
      }
      this.response = responseType === 'blob' ? new Blob([body], { type: 'image/png' }) : body;
      this.responseText = binary ? '' : body;
      this.changeState(MiniGameXMLHttpRequest.DONE);
      this.onload?.();
      this.onloadend?.();
    };
    const inline = isDataURL(url);
    const remote = !inline && !this.isLocalPath(url);
    const fail = (error: any) => {
      const message = error?.errorMessage || error?.errMsg || error?.message || String(error);
      // Only abort() initiates cancellation. Platform errors can contain arbitrary file paths.
      const type = remote && this.isTimeout(error, message) ? 'timeout' : 'error';
      this.fail(request, type, false, message);
    };

    this.onloadstart?.();
    if (this.pending !== request) return;
    const timed = timeout > 0 && Number.isFinite(timeout);
    if (timed) request.timer = setTimeout(() => this.fail(request, 'timeout', true), timeout);
    try {
      if (inline) {
        const bytes = decodeDataURL(url);
        success({ data: binary ? bytes.buffer : new TextDecoder().decode(bytes) });
      } else if (!remote) {
        this.api.getFileSystemManager().readFile({
          filePath: url, ...(!binary && { encoding: 'utf8' }), success, fail
        });
      } else {
        request.task = this.api.request({
          data, url, method: this.method,
          ...this.requestOptions(this.headers, dataType, binary ? 'arraybuffer' : 'text'),
          ...(timed && { timeout }), success, fail
        });
      }
    } catch (error) {
      if (this.pending !== request) throw error;
      fail(error);
    }
  }

  private fail(request: PendingRequest, type: 'abort' | 'timeout' | 'error', cancel: boolean, message?: string) {
    if (!this.finish(request, cancel)) return;
    this.resetResponse();
    this.changeState(MiniGameXMLHttpRequest.DONE);
    if (type === 'error') this.onerror?.(message);
    else if (type === 'timeout') this.ontimeout?.();
    else this.onabort?.();
    this.onloadend?.();
  }

  private finish(request: PendingRequest, cancel = false) {
    if (this.pending !== request) return false;
    // A native abort may synchronously call fail. Detach before invoking it.
    this.pending = undefined;
    if (request.timer !== undefined) clearTimeout(request.timer);
    if (cancel) request.task?.abort?.();
    return true;
  }

  private changeState(state: number) {
    this.readyState = state;
    this.onreadystatechange?.();
  }
}
