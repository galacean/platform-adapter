import { HTMLImageElement } from "../../../../common/polyfill/HTMLImageElement";

export default function Image() {
  const image = my.createImage();
  const nativeProto = Object.getPrototypeOf(image);
  if (nativeProto && nativeProto !== Object.prototype && !(image instanceof HTMLImageElement)) {
    Object.setPrototypeOf(nativeProto, new HTMLImageElement());
  }

  Object.assign(image, {
    addEventListener(event: string, cb: () => {}) {
      image[`on${event}`] = cb.bind(image);
    },
    removeEventListener(event: string) {
      image[`on${event}`] = null;
    },
  });

  return image;
}
