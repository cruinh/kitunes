import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { DEFAULT_FONT_SCALE } from '../lib/fontScale';

export type ThemePreference = 'system' | 'light' | 'dark';
export type AlbumsView = 'list' | 'grid'; // persisted
export type VideosView = 'list' | 'grid'; // persisted — shared between Movies and TV Shows
export type LibraryColWidths = { album: number; albumArtist: number; videoType: number }; // persisted

type UiStore = {
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  albumsView: AlbumsView;
  setAlbumsView: (view: AlbumsView) => void;
  albumGridCols: number; // persisted
  setAlbumGridCols: (cols: number) => void;
  videosView: VideosView;
  setVideosView: (view: VideosView) => void;
  videosGridCols: number; // persisted
  setVideosGridCols: (cols: number) => void;
  libraryColWidths: LibraryColWidths;
  setLibraryColWidth: (col: keyof LibraryColWidths, width: number) => void;
  fontScale: number;
  setFontScale: (scale: number) => void;
  fontSizeSheetVisible: boolean;
  setFontSizeSheetVisible: (visible: boolean) => void;
  nowPlayingVisible: boolean;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
};

export const useUiStore = create<UiStore>()(
  persist(
    (set) => ({
      theme: 'system',
      setTheme: (theme) => set({ theme }),
      albumsView: 'list',
      setAlbumsView: (albumsView) => set({ albumsView }),
      albumGridCols: 2,
      setAlbumGridCols: (albumGridCols) => set({ albumGridCols }),
      videosView: 'list',
      setVideosView: (videosView) => set({ videosView }),
      videosGridCols: 3,
      setVideosGridCols: (videosGridCols) => set({ videosGridCols }),
      libraryColWidths: { album: 180, albumArtist: 130, videoType: 100 },
      setLibraryColWidth: (col, width) => set((s) => ({ libraryColWidths: { ...s.libraryColWidths, [col]: width } })),
      fontScale: DEFAULT_FONT_SCALE,
      setFontScale: (fontScale) => set({ fontScale }),
      fontSizeSheetVisible: false,
      setFontSizeSheetVisible: (fontSizeSheetVisible) => set({ fontSizeSheetVisible }),
      nowPlayingVisible: false,
      openNowPlaying: () => set({ nowPlayingVisible: true }),
      closeNowPlaying: () => set({ nowPlayingVisible: false }),
    }),
    {
      name: 'ui-store',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ theme: state.theme, albumsView: state.albumsView, albumGridCols: state.albumGridCols, videosView: state.videosView, videosGridCols: state.videosGridCols, libraryColWidths: state.libraryColWidths, fontScale: state.fontScale }),
    }
  )
);
