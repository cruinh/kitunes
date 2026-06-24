import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

export type VideoItemPrefs = {
  ffmpegAudio: number | null;
  ffmpegSubtitle: number | null;
  ffmpegQuality: 'high' | 'medium' | 'low';
  ffmpegMaxRes: number | null;
  hlsResolution: number | null;
  hlsAudio: number | null;
  hlsSubtitle: number | null;
  hlsBurnSubtitle: number | null;
};

type VideoPrefsStore = {
  prefs: Record<number, Partial<VideoItemPrefs>>;
  setPrefs: (itemId: number, update: Partial<VideoItemPrefs>) => void;
};

export const useVideoPrefsStore = create<VideoPrefsStore>()(
  persist(
    (set) => ({
      prefs: {},
      setPrefs: (itemId, update) =>
        set((state) => ({
          prefs: {
            ...state.prefs,
            [itemId]: { ...state.prefs[itemId], ...update },
          },
        })),
    }),
    {
      name: 'video-prefs-store',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
