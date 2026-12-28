import { Blob } from "./Blob";
import FileReader from "./FileReader";
import HTMLElement from "./HTMLElement";
import { URL } from "./URL";
import { URLSearchParams } from "./URLSearchParams";
import { HTMLCanvasElement } from "./HTMLCanvasElement";
import { HTMLImageElement } from "./HTMLImageElement";
import Performance from "./Performance";
import Navigator from "./Navigator";

export default interface Window {
  canvas: HTMLElement,
  document,
  navigator: Navigator,
  XMLHttpRequest,
  WebSocket,
  Image,
  Audio,
  AudioContext,
  FileReader: typeof FileReader,
  HTMLElement,
  localStorage: {},
  location: { href: string; hostname?: string; reload(): void },
  Blob: typeof Blob,
  URL: typeof URL,
  URLSearchParams: typeof URLSearchParams,
  innerWidth: number,
  innerHeight: number,
  devicePixelRatio: number,
  screen: {},
  ontouchstart,
  ontouchmove,
  ontouchend,
  performance: Performance,
  HTMLImageElement: typeof HTMLImageElement,
  HTMLCanvasElement: typeof HTMLCanvasElement,
  setTimeout,
  setInterval,
  clearTimeout,
  clearInterval,
  requestAnimationFrame,
  cancelAnimationFrame,
  OffscreenCanvas,
  TextDecoder,
  atob: (input: string) => string,
}
