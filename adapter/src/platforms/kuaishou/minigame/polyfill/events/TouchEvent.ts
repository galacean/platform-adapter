import platformAdapter from '../../../../../common/global/PlatformAdapter';
import TouchEvent from '../../../../../common/polyfill/events/TouchEvent';

function touchEventHandlerFactory(type: string) {
  return (event) => {
    const touchEvent = new TouchEvent(type);
    const canvas = platformAdapter.window.canvas;
    touchEvent.target = canvas;
    touchEvent.currentTarget = canvas;
    touchEvent.touches = event.touches;
    touchEvent.targetTouches = Array.prototype.slice.call(event.touches);
    touchEvent.changedTouches = event.changedTouches;
    touchEvent.timeStamp = event.timeStamp;
    platformAdapter.document.dispatchEvent(touchEvent);
  }
};

(typeof ks !== "undefined" ? ks : wx).onTouchStart(touchEventHandlerFactory('touchstart'));
(typeof ks !== "undefined" ? ks : wx).onTouchMove(touchEventHandlerFactory('touchmove'));
(typeof ks !== "undefined" ? ks : wx).onTouchEnd(touchEventHandlerFactory('touchend'));
(typeof ks !== "undefined" ? ks : wx).onTouchCancel(touchEventHandlerFactory('touchcancel'));
