const sysInfo = (typeof ks !== "undefined" ? ks : wx).getSystemInfoSync();

export const innerWidth = sysInfo.screenWidth || sysInfo.windowWidth;
export const innerHeight = sysInfo.screenHeight || sysInfo.windowHeight;
export const devicePixelRatio = sysInfo.devicePixelRatio || (sysInfo as any).pixelRatio || 1;

export { default as performance } from './Performance';
