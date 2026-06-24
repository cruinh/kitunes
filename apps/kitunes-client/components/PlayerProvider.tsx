import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as audioController from '../lib/controller';
import * as videoController from '../lib/videoController';
import { usePlaybackStore } from '../store/playbackStore';

export function PlayerProvider() {
  useEffect(() => {
    audioController.init();
    videoController.init();
    return () => {
      audioController.dispose();
      videoController.dispose();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      // Don't intercept spacebar when the user is typing in an input.
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      const { status, play, pause } = usePlaybackStore.getState();
      if (status === 'playing') pause();
      else if (status === 'paused') play();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return null;
}
