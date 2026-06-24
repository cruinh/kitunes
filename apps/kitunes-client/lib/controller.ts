import * as Player from './player';
import { stream, library } from './api';
import { showAlert } from './alert';
import { usePlaybackStore } from '../store/playbackStore';
import { savePlaybackState, loadPlaybackState, clearPlaybackState } from './persistence';

// Guards against the controller writing position back to the store and then
// reacting to that write as if it were a user-initiated seek.
let writingFromPlayer = false;

// When non-null, the controller will seek the player to this position (ms)
// once the audio has finished loading. Used for playback resume on page load.
let restoredPosition: number | null = null;

let unsubscribeStore: (() => void) | null = null;
let unsubscribePlayer: (() => void) | null = null;

const SAVE_INTERVAL_MS = 5000;
let lastSavedAt = 0;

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

export function init(): void {
  // ── Restore saved playback state ──────────────────────────────────────────
  const saved = loadPlaybackState();
  if (saved?.queue?.length) {
    const item = saved.queue[saved.currentIndex ?? 0];
    if (item) {
      const restoredIndex = saved.currentIndex ?? 0;
      // Validate persisted shuffle order — indices must all be in range for the queue.
      const validShuffleOrder =
        saved.shuffleOrder?.length === saved.queue.length &&
        saved.shuffleOrder.every((i) => i >= 0 && i < saved.queue.length)
          ? saved.shuffleOrder
          : null;
      usePlaybackStore.setState({
        queue: saved.queue,
        currentIndex: restoredIndex,
        position: saved.position ?? 0,
        status: 'paused',
        shuffleOrder: validShuffleOrder,
        shufflePos: validShuffleOrder ? (saved.shufflePos ?? 0) : 0,
        ...(saved.repeatMode != null ? { repeatMode: saved.repeatMode } : {}),
        ...(saved.volume != null ? { volume: saved.volume } : {}),
        ...(saved.muted != null ? { muted: saved.muted } : {}),
      });
      // Apply restored volume to the player immediately.
      Player.setVolume(saved.muted ? 0 : (saved.volume ?? 1));

      if (item.type === 'audio') {
        // Load the track so it's ready to play. Seek happens once loaded.
        restoredPosition = saved.position ?? 0;
        Player.loadTrack(stream.url(item.id));
      }
      // Video: queue is restored but the video player in NowPlayingScreen
      // manages its own element — no pre-load needed here.
    }
  }

  // ── Player → Store (audio) ────────────────────────────────────────────────
  const subscription = Player.addStatusListener((status) => {
    if (status.error) {
      usePlaybackStore.setState({ status: 'error' });
      showAlert(
        'Playback Error',
        'Could not play this track. Check that the media server is running and try again.'
      );
      return;
    }

    const { queue, currentIndex } = usePlaybackStore.getState();
    const currentItem = queue[currentIndex];
    if (currentItem?.type !== 'audio') return;

    if (restoredPosition !== null) {
      writingFromPlayer = true;
      usePlaybackStore.setState({ duration: Math.round(status.duration * 1000) });
      writingFromPlayer = false;

      if (status.isLoaded) {
        const pos = restoredPosition;
        restoredPosition = null;
        Player.seekTo(pos);
        writingFromPlayer = true;
        usePlaybackStore.setState({ position: pos });
        writingFromPlayer = false;
      }
      return;
    }

    writingFromPlayer = true;
    usePlaybackStore.setState({
      position: Math.round(status.currentTime * 1000),
      duration: Math.round(status.duration * 1000),
    });
    writingFromPlayer = false;

    const storeStatus = usePlaybackStore.getState().status;
    if (storeStatus === 'loading' && status.playing) {
      usePlaybackStore.setState({ status: 'playing' });
    }

    if (status.didJustFinish) {
      handleTrackFinished(currentItem.id);
    }
  });

  unsubscribePlayer = () => subscription.remove();

  // ── Store → Player ────────────────────────────────────────────────────────
  unsubscribeStore = usePlaybackStore.subscribe((state, prev) => {
    const currentItem = state.queue[state.currentIndex];
    const isAudio = currentItem?.type === 'audio';

    if (state.volume !== prev.volume || state.muted !== prev.muted) {
      Player.setVolume(state.muted ? 0 : state.volume);
    }

    // Stop audio when a non-audio track starts loading (e.g. user starts a video).
    if (!isAudio && state.status === 'loading' && prev.status !== 'loading') {
      Player.pause();
    }

    if (isAudio) {
      if (state.status === 'loading' && prev.status !== 'loading') {
        restoredPosition = null;
        Player.setVolume(state.muted ? 0 : state.volume);
        Player.loadTrack(stream.url(currentItem.id));
        Player.play();
      } else if (state.status === 'playing' && prev.status === 'paused') {
        Player.play();
      } else if (state.status === 'paused' && prev.status === 'playing') {
        Player.pause();
      } else if (!writingFromPlayer && state.position !== prev.position) {
        Player.seekTo(state.position);
      }
    }

    if (state.status !== 'idle' && state.queue.length > 0) {
      const now = Date.now();
      const queueOrIndexChanged =
        state.queue !== prev.queue || state.currentIndex !== prev.currentIndex;
      if (
        queueOrIndexChanged ||
        state.repeatMode !== prev.repeatMode ||
        state.volume !== prev.volume ||
        state.muted !== prev.muted ||
        now - lastSavedAt >= SAVE_INTERVAL_MS
      ) {
        lastSavedAt = now;
        savePlaybackState({
          queue: state.queue,
          currentIndex: state.currentIndex,
          position: state.position,
          repeatMode: state.repeatMode,
          volume: state.volume,
          muted: state.muted,
          shuffleOrder: state.shuffleOrder ?? undefined,
          shufflePos: state.shufflePos,
        });
      }
    }
  });
}

export function dispose(): void {
  // Final save so position is current right up to page close.
  const { queue, currentIndex, position, status, repeatMode, volume, muted, shuffleOrder, shufflePos } = usePlaybackStore.getState();
  if (status !== 'idle' && queue.length > 0) {
    savePlaybackState({ queue, currentIndex, position, repeatMode, volume, muted, shuffleOrder: shuffleOrder ?? undefined, shufflePos });
  }

  unsubscribeStore?.();
  unsubscribePlayer?.();
  Player.remove();
  unsubscribeStore = null;
  unsubscribePlayer = null;
}
