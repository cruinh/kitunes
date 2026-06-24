import { create } from 'zustand';
import type { MediaItem } from '../lib/types';

type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type RepeatMode = 'off' | 'shuffle' | 'repeat' | 'repeat-one';

type PlaybackStore = {
  queue: MediaItem[];
  currentIndex: number;
  shuffleOrder: number[] | null;
  shufflePos: number;
  status: PlaybackStatus;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeatMode: RepeatMode;
  setQueue: (items: MediaItem[], startIndex?: number) => void;
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  seekTo: (positionMs: number) => void;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  jumpTo: (index: number) => void;
  cycleRepeatMode: () => void;
};

// Fisher-Yates shuffle with an optional item placed first.
function generateShuffle(length: number, startAt = -1): number[] {
  const arr = Array.from({ length }, (_, i) => i);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (startAt >= 0 && startAt < length) {
    const pos = arr.indexOf(startAt);
    [arr[0], arr[pos]] = [arr[pos], arr[0]];
  }
  return arr;
}

export const usePlaybackStore = create<PlaybackStore>()((set, get) => ({
  queue: [],
  currentIndex: 0,
  shuffleOrder: null,
  shufflePos: 0,
  status: 'idle',
  position: 0,
  duration: 0,
  volume: 1,
  muted: false,
  repeatMode: 'off',

  setQueue: (items, startIndex = 0) => {
    const { repeatMode } = get();
    const shuffleOrder = repeatMode === 'shuffle' ? generateShuffle(items.length, startIndex) : null;
    set({ queue: items, currentIndex: startIndex, status: 'loading', position: 0, shuffleOrder, shufflePos: 0 });
  },

  play: () => set({ status: 'playing' }),
  pause: () => set({ status: 'paused' }),

  next: () => {
    const { queue, currentIndex, repeatMode, shuffleOrder, shufflePos } = get();
    if (repeatMode === 'shuffle' && shuffleOrder) {
      const nextPos = shufflePos + 1;
      if (nextPos >= shuffleOrder.length) {
        // Finished a full pass — reshuffle and loop.
        const newOrder = generateShuffle(queue.length);
        set({ shuffleOrder: newOrder, shufflePos: 0, currentIndex: newOrder[0], status: 'loading', position: 0 });
      } else {
        set({ shufflePos: nextPos, currentIndex: shuffleOrder[nextPos], status: 'loading', position: 0 });
      }
    } else if (repeatMode === 'repeat' && currentIndex === queue.length - 1) {
      set({ currentIndex: 0, status: 'loading', position: 0 });
    } else if (currentIndex < queue.length - 1) {
      set({ currentIndex: currentIndex + 1, status: 'loading', position: 0 });
    }
  },

  previous: () => {
    const { currentIndex, position, duration, repeatMode, shuffleOrder, shufflePos } = get();
    // If past the first 5% of the track, restart rather than going back.
    if (duration > 0 && position > duration * 0.05) {
      set({ position: 0 });
      return;
    }
    if (repeatMode === 'shuffle' && shuffleOrder) {
      if (shufflePos > 0) {
        const prevPos = shufflePos - 1;
        set({ shufflePos: prevPos, currentIndex: shuffleOrder[prevPos], status: 'loading', position: 0 });
      } else {
        set({ position: 0 });
      }
      return;
    }
    if (currentIndex > 0) {
      set({ currentIndex: currentIndex - 1, status: 'loading', position: 0 });
    } else {
      set({ position: 0 });
    }
  },

  seekTo: (positionMs) => set({ position: positionMs }),

  setVolume: (v) => set({ volume: Math.max(0, Math.min(1, v)), muted: false }),

  toggleMute: () => set((s) => ({ muted: !s.muted })),

  jumpTo: (index) => {
    const { repeatMode, queue } = get();
    if (repeatMode === 'shuffle') {
      const shuffleOrder = generateShuffle(queue.length, index);
      set({ currentIndex: index, status: 'loading', position: 0, shuffleOrder, shufflePos: 0 });
    } else {
      set({ currentIndex: index, status: 'loading', position: 0 });
    }
  },

  cycleRepeatMode: () => {
    const { repeatMode, queue, currentIndex } = get();
    if (queue.length <= 1) {
      set({ repeatMode: repeatMode === 'off' ? 'repeat' : 'off', shuffleOrder: null, shufflePos: 0 });
    } else {
      const modes: RepeatMode[] = ['off', 'shuffle', 'repeat', 'repeat-one'];
      const next = modes[(modes.indexOf(repeatMode) + 1) % modes.length];
      const shuffleOrder = next === 'shuffle' ? generateShuffle(queue.length, currentIndex) : null;
      set({ repeatMode: next, shuffleOrder, shufflePos: 0 });
    }
  },

}));
