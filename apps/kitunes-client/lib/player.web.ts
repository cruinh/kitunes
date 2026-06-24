// Web implementation using HTMLAudioElement.
// Metro automatically uses this file instead of player.ts on web.

import type { PlayerStatus } from './playerTypes';

type StatusListener = (status: PlayerStatus) => void;

let audio: HTMLAudioElement | null = null;
const listeners = new Set<StatusListener>();
let _didJustFinish = false;
let _hasError = false;
// Tracks the desired volume so it can be applied when the element is first created.
let _volume = 1;

function getAudio(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio();
    audio.volume = _volume;
    audio.addEventListener('timeupdate', emit);
    audio.addEventListener('playing', emit);
    audio.addEventListener('pause', emit);
    audio.addEventListener('waiting', emit);
    audio.addEventListener('canplay', emit);
    audio.addEventListener('loadedmetadata', emit);
    audio.addEventListener('ended', () => {
      _didJustFinish = true;
      emit();
    });
  }
  return audio;
}

function emit(): void {
  if (!audio) return;
  const status = {
    currentTime: audio.currentTime,
    duration: Number.isFinite(audio.duration) ? audio.duration : 0,
    playing: !audio.paused && !audio.ended,
    didJustFinish: _didJustFinish,
    isLoaded: audio.readyState >= 2,
    isBuffering: audio.networkState === audio.NETWORK_LOADING && audio.readyState < 3,
    error: _hasError,
  };
  _didJustFinish = false;
  _hasError = false;
  listeners.forEach((l) => l(status));
}

export function loadTrack(url: string): void {
  _hasError = false;
  const a = getAudio();
  a.src = url;
  a.load();
}

export function play(): void {
  getAudio().play().catch((err: unknown) => {
    // AbortError is normal — play() interrupted by a rapid pause/load. Ignore silently.
    if (err instanceof DOMException && err.name === 'AbortError') return;
    _hasError = true;
    emit();
  });
}

export function pause(): void {
  getAudio().pause();
}

// Matches the native player.ts convention: seekTo takes ms.
export function seekTo(ms: number): void {
  getAudio().currentTime = ms / 1000;
}

export function addStatusListener(listener: StatusListener) {
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) };
}

export function setVolume(v: number): void {
  _volume = v;
  if (audio) audio.volume = v;
}

export function remove(): void {
  audio?.pause();
  audio = null;
  listeners.clear();
}

export function getHTMLAudioElement(): HTMLAudioElement | null {
  return audio;
}
