<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useAttrs,
  watch,
  type CSSProperties,
  type StyleValue,
} from 'vue';
import type { BorderBeamColorVariant, BorderBeamProps, BorderBeamSize, BorderBeamTheme } from './types';
import { registerPulseInstance } from './pulseDriver';
import type { DitherController } from './dither';
import { generateBeamCSS, getPulseDriverConfig, sizePresets, sizeThemePresets } from './styles';

defineOptions({
  inheritAttrs: false,
});

const props = withDefaults(defineProps<BorderBeamProps>(), {
  size: 'md',
  look: 'glow',
  colorVariant: 'colorful',
  theme: 'dark',
  staticColors: false,
  active: true,
  done: false,
  glowSize: 1,
  hueRange: 30,
  strength: 1,
});

const emit = defineEmits<{
  activate: [];
  deactivate: [];
  animationEnd: [event: AnimationEvent];
}>();

const attrs = useAttrs();
const wrapper = ref<HTMLDivElement | null>(null);
const systemTheme = ref<'dark' | 'light'>('dark');
const isDither = computed(() => props.look === 'dither');
// Dither handles completion on the existing canvas so it can resume in place.
const isActive = computed(() => props.active && (isDither.value || !props.done));
const isFading = ref(false);
const isVisible = ref(true);
const detectedRadius = ref<number | null>(null);
const pulseGlowScale = ref({ x: 1, y: 1 });
const id = `vbb-${Math.random().toString(36).slice(2, 11)}`;

let themeCleanup: (() => void) | undefined;
let mutationObserver: MutationObserver | undefined;
let intersectionObserver: IntersectionObserver | undefined;
let resizeObserver: ResizeObserver | undefined;
let pulseCleanup: (() => void) | undefined;
let styleElement: HTMLStyleElement | undefined;

const resolvedTheme = computed<'dark' | 'light'>(() => resolveTheme(props.theme, systemTheme.value));
const themeConfig = computed(() => sizeThemePresets[props.size][resolvedTheme.value]);
const sizeConfig = computed(() => sizePresets[props.size]);
const isPulse = computed(() => props.size === 'pulse-inner' || props.size === 'pulse-outside');

const finalBorderRadius = computed(() => props.borderRadius ?? detectedRadius.value ?? sizeConfig.value.borderRadius);
const finalDuration = computed(() => props.duration ?? (props.size === 'line' ? 3.1 : isPulse.value ? 2.3 : 1.96));
const finalSaturation = computed(() => props.saturation ?? themeConfig.value.saturation);
const finalBrightness = computed(() => props.brightness ?? themeConfig.value.brightness ?? 1.3);
const finalHueRange = computed(() => props.size === 'line' ? Math.min(props.hueRange, 13) : props.hueRange);
const finalStaticColors = computed(() => props.colorVariant === 'mono' ? true : props.staticColors);

const generatedCss = computed(() => generateBeamCSS({
  id,
  borderRadius: finalBorderRadius.value,
  borderWidth: sizeConfig.value.borderWidth,
  duration: finalDuration.value,
  strokeOpacity: themeConfig.value.strokeOpacity,
  innerOpacity: themeConfig.value.innerOpacity,
  bloomOpacity: themeConfig.value.bloomOpacity,
  innerShadow: themeConfig.value.innerShadow,
  size: props.size,
  colorVariant: props.colorVariant,
  staticColors: finalStaticColors.value,
  brightness: finalBrightness.value,
  saturation: finalSaturation.value,
  glowSize: props.glowSize,
  hueRange: finalHueRange.value,
  theme: resolvedTheme.value,
  hairlineOpacity: themeConfig.value.hairlineOpacity,
}));

const css = computed(() => isDither.value
  ? `[data-beam="${id}"] { position: relative; isolation: isolate; border-radius: ${finalBorderRadius.value}px; overflow: ${props.size === 'pulse-outside' ? 'visible' : 'clip'}; overflow-clip-margin: border-box; }`
  : props.css
  ? `${generatedCss.value}\n${props.css.split('{id}').join(id)}`
  : generatedCss.value);

const driverConfig = computed(() => isPulse.value && !isDither.value
  ? getPulseDriverConfig(
    props.size,
    resolvedTheme.value,
    finalDuration.value,
    finalHueRange.value,
    finalStaticColors.value,
    id,
  )
  : null);

const mergedStyle = computed<CSSProperties>(() => {
  const style = normalizeStyle(attrs.style as StyleValue | undefined);

  style['--beam-strength' as keyof CSSProperties] = clamp(props.strength, 0, 1) as never;

  if (props.size === 'pulse-outside') {
    style['--pulse-glow-sx' as keyof CSSProperties] = pulseGlowScale.value.x as never;
    style['--pulse-glow-sy' as keyof CSSProperties] = pulseGlowScale.value.y as never;
  }

  return style;
});

const rootAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs;

  return rest;
});

watch([isActive, isDither], ([active, ditherLook], [wasActive, wasDither]) => {
  if (active) {
    isFading.value = false;
    return;
  }

  if (!wasActive && !isFading.value) return;

  // Only an existing glow can finish a CSS fade-out.
  const reducedPulse = isPulse.value && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  isFading.value = !wasDither && !ditherLook && !reducedPulse;
  if (!isFading.value) emit('deactivate');
});

watch(() => [props.borderRadius, props.size], () => {
  nextTick(() => {
    detectBorderRadius();
    measurePulseGlow();
  });
});

watch(() => driverConfig.value, registerPulse, { flush: 'post' });
let dither: DitherController | undefined;
const ditherConfig = computed(() => ({
  size: props.size, theme: resolvedTheme.value, colorVariant: props.colorVariant,
  strength: props.strength, duration: props.duration, done: props.done,
}));
const moodWeights = computed(() => {
  const reading = props.mood;
  const name = reading && typeof reading === 'object' ? reading.mood : reading;
  const amount = reading && typeof reading === 'object' ? clamp(reading.reaction ?? 1, 0, 1) : 1;

  return {
    confused: name === 'confused' || name === 'lost' ? amount : 0,
    frustrated: name === 'frustrated' ? amount : 0,
  };
});

watch(() => isDither.value && props.active ? wrapper.value : null, async (host, _, onCleanup) => {
  if (!host) return;
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout>;
  onCleanup(() => {
    cancelled = true;
    clearTimeout(timer);
    dither?.destroy();
    dither = undefined;
  });
  const { createDither } = await import('./dither');
  if (cancelled) return;
  dither = createDither(host, ditherConfig.value, moodWeights.value);
  timer = setTimeout(() => emit('activate'), 600);
}, { flush: 'post' });

watch(ditherConfig, config => dither?.update(config));
watch(moodWeights, weights => dither?.setMood(weights));
watch([isActive, isFading, isVisible], registerPulse, { flush: 'post' });

onMounted(() => {
  mountStyleElement();
  watchSystemTheme();
  detectBorderRadius();
  observeChildChanges();
  observeVisibility();
  measurePulseGlow();
  observePulseResize();
  registerPulse();
});

onBeforeUnmount(() => {
  themeCleanup?.();
  mutationObserver?.disconnect();
  intersectionObserver?.disconnect();
  resizeObserver?.disconnect();
  pulseCleanup?.();
  styleElement?.remove();
});

watch(css, value => {
  if (styleElement) {
    styleElement.textContent = value;
  }
});

function resolveTheme(theme: BorderBeamTheme, currentSystemTheme: 'dark' | 'light'): 'dark' | 'light' {
  return theme === 'auto' ? currentSystemTheme : theme;
}

function watchSystemTheme(): void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }

  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  systemTheme.value = mediaQuery.matches ? 'dark' : 'light';

  const handler = (event: MediaQueryListEvent) => {
    systemTheme.value = event.matches ? 'dark' : 'light';
  };

  mediaQuery.addEventListener('change', handler);
  themeCleanup = () => mediaQuery.removeEventListener('change', handler);
}

function detectBorderRadius(): void {
  if (props.borderRadius != null) {
    return;
  }

  const child = wrapper.value?.firstElementChild as HTMLElement | null;

  if (!child) {
    return;
  }

  const radius = parseFloat(getComputedStyle(child).borderTopLeftRadius);

  if (!Number.isNaN(radius) && radius > 0) {
    detectedRadius.value = radius;
  }
}

function observeChildChanges(): void {
  const element = wrapper.value;

  if (!element || typeof MutationObserver === 'undefined') {
    return;
  }

  mutationObserver = new MutationObserver(detectBorderRadius);
  mutationObserver.observe(element, { childList: true, subtree: false });
}

function observeVisibility(): void {
  const element = wrapper.value;

  if (!element || typeof IntersectionObserver === 'undefined') {
    return;
  }

  intersectionObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      isVisible.value = entry.isIntersecting;
    }
  }, { rootMargin: '256px' });

  intersectionObserver.observe(element);
}

function measurePulseGlow(): void {
  if (props.size !== 'pulse-outside') {
    pulseGlowScale.value = { x: 1, y: 1 };
    return;
  }

  const child = wrapper.value?.firstElementChild as HTMLElement | null;

  if (!child) {
    return;
  }

  const rect = child.getBoundingClientRect();

  if (!rect.width || !rect.height) {
    return;
  }

  const x = Number(clamp(rect.width / 350, 0.35, 4).toFixed(3));
  const y = Number(clamp(rect.height / 140, 0.35, 4).toFixed(3));

  if (pulseGlowScale.value.x !== x || pulseGlowScale.value.y !== y) {
    pulseGlowScale.value = { x, y };
  }
}

function observePulseResize(): void {
  const child = wrapper.value?.firstElementChild as HTMLElement | null;

  if (!child || typeof ResizeObserver === 'undefined') {
    return;
  }

  resizeObserver = new ResizeObserver(measurePulseGlow);
  resizeObserver.observe(child);
}

function registerPulse(): void {
  pulseCleanup?.();
  pulseCleanup = undefined;

  const config = driverConfig.value;
  const element = wrapper.value;

  if (!config || !element || !(isActive.value || isFading.value) || !isVisible.value) {
    return;
  }

  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return;
  }

  pulseCleanup = registerPulseInstance(element, config);
}

function handleAnimationEnd(event: AnimationEvent): void {
  if (isFading.value && event.animationName.includes('fade-out')) {
    isFading.value = false;
    emit('deactivate');
  } else if (event.animationName.includes('fade-in')) {
    emit('activate');
  }

  emit('animationEnd', event);
}

function mountStyleElement(): void {
  if (typeof document === 'undefined') {
    return;
  }

  styleElement = document.createElement('style');
  styleElement.textContent = css.value;
  document.head.appendChild(styleElement);
}

function normalizeStyle(style: StyleValue | undefined): CSSProperties {
  if (style == null || typeof style === 'string') {
    return {};
  }

  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(normalizeStyle));
  }

  return { ...style };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
</script>

<template>
  <div
    v-bind="rootAttrs"
    ref="wrapper"
    :data-beam="id"
    :data-look="isDither ? 'dither' : undefined"
    :data-active="isActive ? '' : undefined"
    :data-fading="isFading ? '' : undefined"
    :data-paused="isActive && !isVisible ? '' : undefined"
    :class="attrs.class"
    :style="mergedStyle"
    @animationend="handleAnimationEnd"
  >
    <slot />
    <div v-if="!isDither" data-beam-bloom />
  </div>
</template>
