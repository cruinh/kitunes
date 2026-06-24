import { createAudioPlayer } from 'expo-audio';
import type { AudioPlayer, AudioStatus } from 'expo-audio';
import type { PlayerStatus } from './playerTypes';

export type { PlayerStatus };

let player: AudioPlayer | null = null;

function getPlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(null);
  }
  return player;
}

export function loadTrack(url: string): void {
  getPlayer().replace({ uri: url });
}

export function play(): void {
  getPlayer().play();
}

export function pause(): void {
  getPlayer().pause();
}

// Store tracks position in ms; expo-audio seekTo takes seconds.
export function seekTo(ms: number): void {
  getPlayer().seekTo(ms / 1000);
}

export function addStatusListener(listener: (status: PlayerStatus) => void) {
  return getPlayer().addListener('playbackStatusUpdate', (s: AudioStatus) => {
    listener({
      currentTime: s.currentTime,
      duration: s.duration ?? 0,
      playing: s.playing,
      didJustFinish: s.didJustFinish,
      isLoaded: s.currentTime > 0 || s.duration > 0,
      isBuffering: s.isBuffering ?? false,
      error: false,
    });
  });
}

// Volume on native is handled by system controls; this is a no-op stub
// so VolumeSlider can import setVolume from this module on all platforms.
export function setVolume(_v: number): void {}

export function remove(): void {
  player?.remove();
  player = null;
}
