import { create } from 'zustand';

type GroupArtworkStore = {
  versions: Record<number, number>;
  bumpVersion: (id: number) => void;
};

export const useGroupArtworkStore = create<GroupArtworkStore>((set) => ({
  versions: {},
  bumpVersion: (id) =>
    set((state) => ({
      versions: { ...state.versions, [id]: (state.versions[id] ?? 0) + 1 },
    })),
}));
