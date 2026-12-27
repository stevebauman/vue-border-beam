import type { HTMLAttributes } from 'vue';

/**
 * Size/type preset for the border beam effect.
 */
export type BorderBeamSize = 'sm' | 'md' | 'line' | 'pulse-outside' | 'pulse-inner';

export type BorderBeamLook = 'glow' | 'dither';
export type BorderBeamMood = 'calm' | 'confused' | 'frustrated' | 'lost' | 'away' | null
  | { mood: string | null; reaction?: number };

/**
 * Theme mode for adapting beam colors to the background.
 */
export type BorderBeamTheme = 'dark' | 'light' | 'auto';

/**
 * Color variant for the beam effect.
 */
export type BorderBeamColorVariant =
  | 'colorful'
  | 'mono'
  | 'ocean'
  | 'sunset'
  | 'forest'
  | 'candy'
  | 'ice'
  | 'gold';

/**
 * Configuration for a size preset.
 */
export interface SizeConfig {
  borderRadius: number;
  borderWidth: number;
  width?: number;
  height?: number;
}

/**
 * Theme color configuration.
 */
export interface ThemeColors {
  strokeOpacity: number;
  innerOpacity: number;
  bloomOpacity: number;
  innerShadow: string;
  saturation: number;
  brightness?: number;
  hairlineOpacity?: number;
}

/**
 * Props for the BorderBeam component.
 */
export interface BorderBeamProps extends /* @vue-ignore */ HTMLAttributes {
  size?: BorderBeamSize;
  look?: BorderBeamLook;
  mood?: BorderBeamMood;
  colorVariant?: BorderBeamColorVariant;
  theme?: BorderBeamTheme;
  staticColors?: boolean;
  duration?: number;
  active?: boolean;
  /** Fade out when work finishes and resume when set back to false. */
  done?: boolean;
  borderRadius?: number;
  brightness?: number;
  saturation?: number;
  /**
   * Multiplies the blur radius of every glow layer.
   *
   * @default 1
   */
  glowSize?: number;
  hueRange?: number;
  strength?: number;
  /** Extra CSS appended after the generated styles. `{id}` is replaced with the instance ID. */
  css?: string;
}
