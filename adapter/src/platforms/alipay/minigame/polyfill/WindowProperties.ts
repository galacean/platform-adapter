const sysInfo = my.getSystemInfoSync();

export const innerWidth = sysInfo.screenWidth || sysInfo.windowWidth;
export const innerHeight = sysInfo.screenHeight || sysInfo.windowHeight;
export const devicePixelRatio = sysInfo.pixelRatio || (sysInfo as any).devicePixelRatio || 1;

export { default as performance } from './Performance';
