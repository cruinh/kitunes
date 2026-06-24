import * as VideoPlayer from './videoPlayer';
import { library } from './api';
import { usePlaybackStore } from '../store/playbackStore';
import { clearPlaybackState } from './persistence';

// Guards against the controller writing position back to the store and then
// reacting to that write as if it were a user-initiated seek.
let writingFromPlayer = false;

function handleTrackFinished(itemId: number): void {
  library.markPlayed(itemId).catch(() => {});
  const { queue, currentIndex, repeatMode } = usePlaybackStore.getState();
  if (repeatMode === 'repeat-one') {
    usePlaybackStore.setState({ status: 'loading', position: 0 });
  } else if (repeatMode === 'shuffle' || repeatMode === 'repeat' || currentIndex < queue.length - 1) {
    usePlaybackStore.getState().next();
  } else {
    usePlaybackStore.setState({ status: 'idle', position: 0 });
    clearPlaybackState();
  }
}

let unsubscribeStore: (() => void) | null = null;
let unsubscribePlayer: (() => void) | null = null;

// Position is written to Zustand only for persistence; display is handled
// locally in PlaybackControls via addStatusListener. 5 s matches SAVE_INTERVAL_MS.
const POSITION_WRITE_INTERVAL_MS = 5000;
let lastPositionWrite = 0;

export function init(): void {
  // ── VideoPlayer → Store ───────────────────────────────────────────────────

  const subscription = VideoPlayer.addStatusListener((status) => {
    const currentItem = usePlaybackStore.getState().queue[usePlaybackStore.getState().currentIndex];
    if (currentItem?.type !== 'video') return;

    const now = Date.now();
    if (now - lastPositionWrite >= POSITION_WRITE_INTERVAL_MS || status.didJustFinish) {
      lastPositionWrite = now;
      writingFromPlayer = true;
      // Use the item's known duration as a floor — HLS streams report a growing
      // duration while FFmpeg is still encoding, so clamp upwards to the DB value.
      const knownDuration = currentItem.duration ?? 0;
      usePlaybackStore.setState({
        position: Math.round(status.currentTime * 1000),
        duration: Math.round(Math.max(status.duration, knownDuration) * 1000),
      });
      writingFromPlayer = false;
    }

    const storeStatus = usePlaybackStore.getState().status;

    // Confirm loading completed — player is now playing.
    if (storeStatus === 'loading' && status.playing) {
      usePlaybackStore.setState({ status: 'playing' });
    }

    if (status.didJustFinish) {
      handleTrackFinished(currentItem.id);
    }
  });

  unsubscribePlayer = () => subscription.remove();

  // ── Store → VideoPlayer ───────────────────────────────────────────────────

  unsubscribeStore = usePlaybackStore.subscribe((state, prev) => {
    const currentItem = state.queue[state.currentIndex];

    // Stop video when a non-video track starts loading (e.g. user starts audio).
    if (currentItem?.type !== 'video' && state.status === 'loading' && prev.status !== 'loading') {
      VideoPlayer.pause();
    }

    if (currentItem?.type !== 'video') return;

    if (state.volume !== prev.volume || state.muted !== prev.muted) {
      VideoPlayer.setVolume(state.muted ? 0 : state.volume);
    }

    // New track requested or repeat restart — sync volume then seek and play.
    if (state.status === 'loading' && prev.status !== 'loading') {
      lastPositionWrite = 0;
      VideoPlayer.setVolume(state.muted ? 0 : state.volume);
      VideoPlayer.seekTo(0);
      VideoPlayer.play();
      return;
    }

    // Play / pause toggled by UI.
    if (state.status === 'playing' && prev.status === 'paused') {
      VideoPlayer.play();
      return;
    }
    if (state.status === 'paused' && prev.status === 'playing') {
      VideoPlayer.pause();
      return;
    }

    // Seek requested by UI — ignore writes that came from the player itself.
    if (!writingFromPlayer && state.position !== prev.position) {
      VideoPlayer.seekTo(state.position);
    }
  });
}

export function dispose(): void {
  unsubscribeStore?.();
  unsubscribePlayer?.();
  unsubscribeStore = null;
  unsubscribePlayer = null;
}
