import platformAdapter from '../global/PlatformAdapter';

export default function OffscreenCanvas(width: number, height: number) {
  return Object.assign(platformAdapter.document.createElement('canvas'), { width, height });
}
