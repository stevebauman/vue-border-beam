import { afterEach, expect, it, vi } from 'vitest';
import { createDither } from '../src/dither';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('covers the border and stops drawing until the same canvas resumes', () => {
  vi.useFakeTimers({ now: 0 });
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => setTimeout(() => frame(Date.now()), 50));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('ResizeObserver', class {
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('Path2D', class {
    rect() {}
  });
  const clearRect = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    clearRect, setTransform() {}, fill() {}, fillRect() {}, drawImage() {},
  } as unknown as CanvasRenderingContext2D);

  const host = document.createElement('div');
  host.style.borderStyle = 'solid';
  host.style.borderWidth = '1px 2px 3px 4px';
  Object.defineProperties(host, {
    offsetWidth: { value: 80 },
    offsetHeight: { value: 40 },
  });
  const config = { size: 'md', theme: 'dark', colorVariant: 'colorful', strength: 1, done: false } as const;
  const beam = createDither(host, config);
  const layer = host.querySelector<HTMLElement>('[data-beam-dither]')!;
  const canvas = layer.querySelector('canvas');
  expect(layer.style.inset).toBe('-1px -2px -3px -4px');

  vi.advanceTimersByTime(700);
  beam.update({ ...config, done: true });
  vi.advanceTimersByTime(100);
  expect(layer.hidden).toBe(false);
  vi.advanceTimersByTime(1000);
  expect(layer.hidden).toBe(true);

  clearRect.mockClear();
  vi.advanceTimersByTime(100);
  expect(clearRect).not.toHaveBeenCalled();

  beam.update(config);
  vi.advanceTimersByTime(100);
  expect(layer.hidden).toBe(false);
  expect(host.querySelector('canvas')).toBe(canvas);
  expect(clearRect).toHaveBeenCalled();
  beam.destroy();
});
