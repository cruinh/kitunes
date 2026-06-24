// Native stub — video on native is handled entirely by expo-video in NowPlayingScreen.
// These no-ops allow videoController.ts to import this module without platform guards.

type StatusListener = (status: {
  currentTime: number;
  duration: number;
  playing: boolean;
  didJustFinish: boolean;
  isBuffering: boolean;
}) => void;

export function register(_el: unknown): void {}
export function unregister(): void {}
export function getElement(): null { return null; }
export function play(): void {}
export function pause(): void {}
export function seekTo(_ms: number): void {}
export function setVolume(_v: number): void {}
export function getCurrentTime(): number { return 0; }
export function addStatusListener(_listener: StatusListener): { remove: () => void } {
  return { remove: () => {} };
}
