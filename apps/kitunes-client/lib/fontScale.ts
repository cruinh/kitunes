export const FONT_SCALE_STEPS = [0.75, 0.875, 1, 1.125, 1.25, 1.5];
export const DEFAULT_FONT_SCALE = 1;

export function applyFontScale(scale: number) {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty('--font-scale', String(scale));
}
