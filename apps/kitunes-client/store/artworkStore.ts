import { create } from 'zustand';

type ArtworkStore = {
  versions: Record<number, number>;
  bumpVersion: (id: number) => void;
};

export const useArtworkStore = create<ArtworkStore>((set) => ({
  versions: {},
  bumpVersion: (id) =>
    set((state) => ({
      versions: { ...state.versions, [id]: (state.versions[id] ?? 0) + 1 },
    })),
}));
