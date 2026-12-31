import platformAdapter from '../global/PlatformAdapter';
import PointerEvent from '../polyfill/events/PointerEvent';

function dispatch(type: string, touch: Touch, timeStamp: number) {
  const event = new PointerEvent(type);
  event.target = event.currentTarget = platformAdapter.window.canvas;
  event.button = type === 'pointerdown' || type === 'pointerup' ? 0 : -1;
  event.buttons = type === 'pointerdown' || type === 'pointermove' ? 1 : 0;
  event.which = event.buttons;
  event.pointerId = touch.identifier;
  event.pointerType = 'touch';
  event.pageX = event.offsetX = touch.pageX;
  event.pageY = event.offsetY = touch.pageY;
  event.clientX = touch.clientX;
  event.clientY = touch.clientY;
  event.pressure = touch.force;
  event.timeStamp = timeStamp;
  platformAdapter.document.dispatchEvent(event);
}

export default function bindPointerEvents(api: any, dispatchTouch?: (type: string, event: TouchEvent) => void) {
  const handler = (type: string, touchType: string) => (event: TouchEvent) => {
    const { changedTouches, touches, timeStamp } = event;
    const changed = changedTouches || touches;
    for (let i = 0; i < changed.length; i++) {
      dispatch(type, changed[i], timeStamp);
      // Touch pointers cannot hover. Release the contact after its up or cancel event.
      if (type === 'pointerup' || type === 'pointercancel') {
        dispatch('pointerleave', changed[i], timeStamp);
      }
    }
    // Each native callback represents one TouchEvent, even when several pointers change.
    dispatchTouch?.(touchType, event);
  };

  api.onTouchStart?.(handler('pointerdown', 'touchstart'));
  api.onTouchMove?.(handler('pointermove', 'touchmove'));
  api.onTouchEnd?.(handler('pointerup', 'touchend'));
  api.onTouchCancel?.(handler('pointercancel', 'touchcancel'));
}
