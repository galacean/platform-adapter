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

function handler(type: string) {
  return ({ changedTouches, touches, timeStamp }: TouchEvent) => {
    const changed = changedTouches || touches;
    for (let i = 0; i < changed.length; i++) {
      dispatch(type, changed[i], timeStamp);
      // Touch pointers cannot hover. Release the contact after its up or cancel event.
      if (type === 'pointerup' || type === 'pointercancel') {
        dispatch('pointerleave', changed[i], timeStamp);
      }
    }
  };
}

export default function bindPointerEvents(api: any) {
  api.onTouchStart?.(handler('pointerdown'));
  api.onTouchMove?.(handler('pointermove'));
  api.onTouchEnd?.(handler('pointerup'));
  api.onTouchCancel?.(handler('pointercancel'));
}
