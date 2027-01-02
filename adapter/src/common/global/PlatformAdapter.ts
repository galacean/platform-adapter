import { atob } from "../polyfill/Base64";
import { Blob } from "../polyfill/Blob";
import Document from '../polyfill/Document';
import EventTarget from "../polyfill/EventTarget";
import FileReader from "../polyfill/FileReader";
import { HTMLCanvasElement } from "../polyfill/HTMLCanvasElement";
import { HTMLImageElement } from "../polyfill/HTMLImageElement";
import TextDecoder from "../polyfill/TextDecoder";
import { URL } from "../polyfill/URL";
import { URLSearchParams } from "../polyfill/URLSearchParams";
import Window from "../polyfill/Window";
import utils from "../utils/Utils";

declare global {
  // Platform api bundles
  const wx: any;         // Wechat
  const tt: any;         // Tiktok
  const ks: any;         // Kuaishou
  const my: any;         // Alipay

  // Platform global vars
  const GameGlobal: any; // Wechat, Tiktok, Kuaishou
  const globalThis: any; // Alipay
}

interface PlatformAdapter {
  document: Document;
  window: Window;
  performance;
}

const document = {
  readyState: 'complete',
  visibilityState: 'visible',
  hidden: false,
  style: {},
  ontouchstart: null,
  ontouchmove: null,
  ontouchend: null,
} as Document;

const old = Object.getPrototypeOf(document);
Object.setPrototypeOf(document, {});
const proto = Object.getPrototypeOf(document);
Object.setPrototypeOf(proto, old);
utils.cloneProperty(Object.getPrototypeOf(document), EventTarget.prototype);

const window = {
  document: document,
  // Browser dependencies parse location.href without a base URL during import.
  location: { href: 'file:///game.js', reload() {} },
  FileReader: FileReader,
  HTMLImageElement: HTMLImageElement,
  HTMLCanvasElement: HTMLCanvasElement,
  Blob: Blob,
  URL: URL,
  URLSearchParams: URLSearchParams,
  TextDecoder: TextDecoder,
  // Engine's BufferLoader decodes a base64 data URL with `atob`, which is rewritten to this.
  atob: atob,
} as Window

const platformAdapter: PlatformAdapter = {
  document: document,
  window: window,
  performance: {}
};

export default platformAdapter;
