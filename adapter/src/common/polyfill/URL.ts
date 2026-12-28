import { btoa } from "./Base64";
import { Blob } from "./Blob";
import { URLSearchParams } from "./URLSearchParams";

// Capture scheme, authority and path only. A query can itself contain a URL.
const absoluteURL = /^([a-z][a-z\d+.-]*:)\/\/([^/?#]*)([^?]*)/i;

export class URL {
  /**
   * fake createObject, use base64 instead
   * @param blob
   */
  static createObjectURL(blob: Blob) {
    const buffer = blob.buffers[0];
    const type = typeof blob.type === "object" ? blob.type.type : blob.type;
    const base64 = _arrayBufferToBase64(buffer);
    const prefix = `data:${type};base64,`;
    return prefix + base64;
  }

  static revokeObjectURL(url: string) {
    // Do nothing
  }
  
  public href: string;
  public origin: string;
  public pathname: string;
  public protocol: string;
  public host: string;
  public hostname: string;
  public port: string;
  public search: string;
  public searchParams: URLSearchParams;

  // todo: 完善URL对象
  constructor(url: string, base = "") {
    const absolute = absoluteURL.exec(url);
    const resolved = absolute ?? absoluteURL.exec(base);
    if (!resolved) {
      throw new TypeError(`Failed to construct 'URL': Invalid URL ${url}${base ? ', base ' + base : ''}`);
    }

    const query = url.indexOf('?');
    if (query >= 0) {
      this.search = url.slice(query);
      this.searchParams = new URLSearchParams(this.search);
    }

    const [, protocol, host, path] = resolved;
    // A bare origin has a root path, including when used as a base.
    let pathname = path.startsWith('/') ? path : '/' + path;
    if (!absolute) {
      const relative = query < 0 ? url : url.slice(0, query);
      pathname = relative.startsWith('/') ? relative : pathname.slice(0, pathname.lastIndexOf('/') + 1) + relative;
    }

    if (protocol === 'files:') {
      this.origin = "null";
      this.host = "";
      if (absolute) pathname = host + pathname;
    } else {
      this.origin = protocol + '//' + host;
      this.host = host;
    }
    const hostAndPort = this.host.split(':');
    this.hostname = hostAndPort[0];
    this.port = hostAndPort.length > 1 ? hostAndPort[1] : "";
    this.pathname = normalizePath(pathname);
    this.protocol = protocol;
    this.href = (this.origin && this.origin !== "null" ? this.origin : protocol + '//') + this.pathname + (this.search ?? '');
  }
}

function _arrayBufferToBase64(buffer: ArrayBuffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  for (let i = 0, len = bytes.byteLength; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Normalizes the given path string.
 *
 * @param path 
 * @returns 
 */
function normalizePath(path: string): string {
  const pathParts = path.split('/');
  const normalizedPathParts = [];
  for (let i = 0, len = pathParts.length; i < len; i++) {
    if (pathParts[i] === '.') {
      continue;
    } else if (pathParts[i] === '..') {
      if (normalizedPathParts.length > 1) {
        normalizedPathParts.pop();
      }
    } else {
      normalizedPathParts.push(pathParts[i]);
    }
  }
  return normalizedPathParts.join('/');
}
