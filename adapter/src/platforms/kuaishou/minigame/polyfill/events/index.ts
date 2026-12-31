import platformAdapter from '../../../../../common/global/PlatformAdapter';
import bindPointerEvents from '../../../../../common/minigame/PointerEvent';
import TouchEvent from '../../../../../common/polyfill/events/TouchEvent';

function canvasTouch(touch: Touch) {
  return { ...touch, target: platformAdapter.window.canvas };
}

bindPointerEvents(typeof ks !== 'undefined' ? ks : wx, (type, source) => {
  const event = new TouchEvent(type);
  event.target = event.currentTarget = platformAdapter.window.canvas;
  event.touches = event.targetTouches = Array.from(source.touches || [], canvasTouch);
  event.changedTouches = Array.from(source.changedTouches || source.touches || [], canvasTouch);
  event.timeStamp = source.timeStamp;
  platformAdapter.document.dispatchEvent(event);
});
