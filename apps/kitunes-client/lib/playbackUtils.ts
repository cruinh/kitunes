import { usePlaybackStore } from '../store/playbackStore';
import { useUiStore } from '../store/uiStore';
import { showConfirm } from './alert';

// Volume curve: cubic power so low positions feel more gradual.
// p and v are both in [0, 1].
const VOLUME_RATE = 3;

/** Convert a 0–1 slider position to a 0–1 volume value. */
export function sliderToVolume(p: number): number {
  return Math.pow(p, VOLUME_RATE);
}

/** Convert a 0–1 volume value back to a 0–1 slider position. */
export function volumeToSlider(v: number): number {
  return Math.pow(v, 1 / VOLUME_RATE);
}

/**
 * Wraps a play action with a confirmation prompt when something is already
 * playing or paused. If the player is idle the action fires immediately.
 * Pass itemId to skip the prompt when the same item is already loaded.
 */
export function startPlayback(action: () => void, itemId?: number): void {
  const { status, queue, currentIndex } = usePlaybackStore.getState();

  if (itemId !== undefined && status !== 'idle' && queue[currentIndex]?.id === itemId) {
    useUiStore.getState().openNowPlaying();
    return;
  }

  if (status === 'idle') {
    action();
    return;
  }

  showConfirm(
    'Replace current playback?',
    'Something is already playing. Start this instead?',
    action,
    'Play',
    () => { }
  );
}
