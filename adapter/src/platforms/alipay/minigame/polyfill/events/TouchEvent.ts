import platformAdapter from '../../../../../common/global/PlatformAdapter';
import TouchEvent from '../../../../../common/polyfill/events/TouchEvent';

function touchEventHandlerFactory(type: string) {
  return (event) => {
    const touchEvent = new TouchEvent(type);
    const canvas = platformAdapter.window.canvas;
    touchEvent.target = canvas;
    touchEvent.currentTarget = canvas;
    touchEvent.touches = event.touches;
    touchEvent.targetTouches = Array.prototype.slice.call(event.touches || []);
    touchEvent.changedTouches = event.changedTouches;
    touchEvent.timeStamp = event.timeStamp;
    platformAdapter.document.dispatchEvent(touchEvent);
  };
}

if (my.onTouchStart) {
  my.onTouchStart(touchEventHandlerFactory('touchstart'));
}
if (my.onTouchMove) {
  my.onTouchMove(touchEventHandlerFactory('touchmove'));
}
if (my.onTouchEnd) {
  my.onTouchEnd(touchEventHandlerFactory('touchend'));
}
if (my.onTouchCancel) {
  my.onTouchCancel(touchEventHandlerFactory('touchcancel'));
}
