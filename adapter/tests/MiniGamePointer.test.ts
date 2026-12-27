import { InputManager, PointerButton } from '@galacean/engine-core';
import { expect, it, vi } from 'vitest';
import bindPointerEvents from '../src/common/minigame/PointerEvent';
import platformAdapter from '../src/common/global/PlatformAdapter';

it('releases a primary touch before accepting a new identifier in single-pointer mode', () => {
  const api = { onTouchStart: vi.fn(), onTouchEnd: vi.fn(), onTouchMove: vi.fn(), onTouchCancel: vi.fn() };
  bindPointerEvents(api);

  const target = platformAdapter.document as unknown as EventTarget;
  const canvas = { width: 100, height: 100, clientWidth: 100, clientHeight: 100, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const time = { frameCount: 0 };
  const input = new InputManager({ time, canvas, _canvas: { _webCanvas: canvas } } as any, {
    pointerTarget: target, keyboardTarget: target, wheelTarget: target
  });
  input.multiPointerEnabled = false;
  const frame = (hook?: typeof api.onTouchStart, identifier?: number) => {
    hook?.mock.calls[0][0]({ changedTouches: [{ identifier, clientX: 5, clientY: 10 }] });
    time.frameCount++;
    input._update();
    input._firePointerScript([]);
  };

  frame(api.onTouchStart, 11);
  expect(input.isPointerDown(PointerButton.Primary)).toBe(true);
  frame(api.onTouchEnd, 11);
  expect(input.isPointerUp(PointerButton.Primary)).toBe(true);
  frame();
  expect(input.pointers).toHaveLength(0);
  frame(api.onTouchStart, 12);
  expect(input.isPointerDown(PointerButton.Primary)).toBe(true);
  frame(api.onTouchCancel, 12);
  expect(input.isPointerUp()).toBe(false);
  frame();
  expect(input.pointers).toHaveLength(0);
  input._destroy();
});
