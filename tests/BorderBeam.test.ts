import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BorderBeam from '../src/BorderBeam.vue';

class TestIntersectionObserver {
  constructor(public callback: IntersectionObserverCallback) {}

  observe(): void {
    this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }

  disconnect(): void {}

  unobserve(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

class TestResizeObserver {
  constructor(public callback: ResizeObserverCallback) {}

  observe(): void {
    this.callback([], this as unknown as ResizeObserver);
  }

  disconnect(): void {}

  unobserve(): void {}
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', TestIntersectionObserver);
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
});

afterEach(() => {
  document.head.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('BorderBeam', () => {
  it('renders slotted content and generated beam layers', () => {
    const wrapper = mount(BorderBeam, {
      props: {
        borderRadius: 18,
      },
      slots: {
        default: '<button class="child">Launch</button>',
      },
    });

    expect(wrapper.find('.child').text()).toBe('Launch');
    expect(wrapper.find('[data-beam]').exists()).toBe(true);
    expect(wrapper.find('[data-beam-bloom]').exists()).toBe(true);
    expect(document.head.querySelector('style')?.textContent).toContain('[data-beam=');
    expect(wrapper.find('[data-beam]').attributes('data-active')).toBe('');
  });

  it('uses props to generate the expected variant css', () => {
    const wrapper = mount(BorderBeam, {
      props: {
        size: 'line',
        colorVariant: 'ocean',
        theme: 'light',
        duration: 4,
        strength: 0.35,
      },
      slots: {
        default: '<div style="border-radius: 12px">Search</div>',
      },
    });

    const style = document.head.querySelector('style')?.textContent ?? '';

    expect(style).toContain('beam-travel');
    expect(style).toContain('4s');
    expect(style).toContain('rgb(80, 60, 200)');
    expect((wrapper.find('[data-beam]').element as HTMLElement).style.getPropertyValue('--beam-strength')).toBe('0.35');
  });

  it('supports the expanded palettes and glow sizing', () => {
    mount(BorderBeam, {
      props: {
        colorVariant: 'candy',
        glowSize: 2,
      },
      slots: {
        default: '<div>Card</div>',
      },
    });

    const style = document.head.querySelector('style')?.textContent ?? '';

    expect(style).toContain('rgb(240, 70, 170)');
    expect(style).toContain('blur(16px)');
    expect(style).not.toContain(',,');
  });

  it('isolates custom rules and keyframes between instances', () => {
    const css = '[data-beam="{id}"] { animation: custom-{id} 1s; } @keyframes custom-{id} { to { opacity: 0.5; } }';
    const first = mount(BorderBeam, { props: { css } });
    const second = mount(BorderBeam, { props: { css } });
    const firstId = first.attributes('data-beam');
    const secondId = second.attributes('data-beam');
    const styles = document.head.querySelectorAll('style');

    expect(firstId).not.toBe(secondId);
    expect(styles[0].textContent).toContain(`animation: custom-${firstId} 1s`);
    expect(styles[0].textContent).toContain(`@keyframes custom-${firstId}`);
    expect(styles[0].textContent).not.toContain(secondId);
    expect(styles[1].textContent).toContain(`animation: custom-${secondId} 1s`);
    expect(styles[1].textContent).not.toContain(firstId);
    expect(styles[0].textContent).not.toContain('{id}');
    expect(first.attributes('css')).toBeUndefined();

    first.unmount();
    expect(styles[0].isConnected).toBe(false);
    expect(styles[1].isConnected).toBe(true);
    second.unmount();
  });

  it('appends, updates, and removes custom css without losing generated styles', async () => {
    const wrapper = mount(BorderBeam);
    const style = document.head.querySelector('style')!;
    const generated = style.textContent;
    const id = wrapper.attributes('data-beam');

    await wrapper.setProps({ css: '[data-beam="{id}"] { color: red; }' });
    expect(style.textContent).toBe(`${generated}\n[data-beam="${id}"] { color: red; }`);

    await wrapper.setProps({ css: '[data-beam="{id}"] { color: blue; }' });
    expect(style.textContent).toBe(`${generated}\n[data-beam="${id}"] { color: blue; }`);

    await wrapper.setProps({ css: '' });
    expect(style.textContent).toBe(generated);
    wrapper.unmount();
    expect(style.isConnected).toBe(false);
  });

  it('clamps strength without changing wrapped content opacity', () => {
    const wrapper = mount(BorderBeam, {
      props: {
        strength: 3,
      },
      slots: {
        default: '<div>Card</div>',
      },
    });

    expect((wrapper.find('[data-beam]').element as HTMLElement).style.getPropertyValue('--beam-strength')).toBe('1');
  });

  it('emits lifecycle events when fade animations finish', async () => {
    const wrapper = mount(BorderBeam, {
      props: {
        active: true,
      },
      slots: {
        default: '<div>Card</div>',
      },
    });

    await wrapper.setProps({ active: false });

    const element = wrapper.find('[data-beam]').element;

    element.dispatchEvent(animationEnd('beam-fade-out-test'));

    expect(wrapper.emitted('deactivate')).toHaveLength(1);
    expect(wrapper.find('[data-beam]').attributes('data-active')).toBeUndefined();

    await wrapper.setProps({ active: true });

    element.dispatchEvent(animationEnd('beam-fade-in-test'));

    expect(wrapper.emitted('activate')).toHaveLength(1);
    expect(wrapper.emitted('animationEnd')).toHaveLength(2);
  });

  it('fades out a completed glow and resumes only while active', async () => {
    const beam = mount(BorderBeam, { props: { done: true } });
    expect(beam.attributes('data-active')).toBeUndefined();
    expect(beam.attributes('data-fading')).toBeUndefined();

    await beam.setProps({ done: false });
    expect(beam.attributes('data-active')).toBe('');

    await beam.setProps({ done: true });
    expect(beam.attributes('data-fading')).toBe('');
    beam.element.dispatchEvent(animationEnd('beam-fade-out-test'));
    expect(beam.emitted('deactivate')).toHaveLength(1);

    await beam.setProps({ active: false, done: false });
    expect(beam.attributes('data-active')).toBeUndefined();
    beam.unmount();
  });

  it('can restart a glow before its completion fade ends', async () => {
    const beam = mount(BorderBeam);
    await beam.setProps({ done: true });
    await beam.setProps({ done: false });

    expect(beam.attributes('data-active')).toBe('');
    expect(beam.attributes('data-fading')).toBeUndefined();
    expect(beam.emitted('deactivate')).toBeUndefined();
    beam.unmount();
  });

  it('registers pulse instances while active', () => {
    mount(BorderBeam, {
      props: {
        size: 'pulse-inner',
      },
      slots: {
        default: '<div>Card</div>',
      },
    });

    expect(requestAnimationFrame).toHaveBeenCalled();
  });

  it('resolves auto theme from system preference', () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })));

    const wrapper = mount(BorderBeam, {
      props: {
        theme: 'auto',
      },
      slots: {
        default: '<div>Card</div>',
      },
    });

    expect(document.head.querySelector('style')?.textContent).toContain('rgba(255, 255, 255');
  });
});

function animationEnd(animationName: string): Event {
  const event = new Event('animationend', { bubbles: true });

  Object.defineProperty(event, 'animationName', {
    value: animationName,
  });

  return event;
}
