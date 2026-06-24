// Web implementation — manages the HTMLVideoElement registered by VideoProvider.web.tsx.
// All control is imperative; no React state or effects involved.

type StatusListener = (status: {
  currentTime: number;
  duration: number;
  playing: boolean;
  didJustFinish: boolean;
  isBuffering: boolean;
}) => void;

let video: HTMLVideoElement | null = null;
let playPromise: Promise<void> | null = null;
let pendingPlay = false;
let pendingSeek: number | null = null;
let _didJustFinish = false;

// Last volume applied via setVolume — restored to fresh elements on register.
let currentVolume = 1;

const listeners = new Set<StatusListener>();

function emit(): void {
  if (!video) return;
  const status = {
    currentTime: video.currentTime,
    duration: Number.isFinite(video.duration) ? video.duration : 0,
    playing: !video.paused && !video.ended,
    didJustFinish: _didJustFinish,
    isBuffering: video.networkState === video.NETWORK_LOADING && video.readyState < 3,
  };
  _didJustFinish = false;
  listeners.forEach((l) => l(status));
}

function _play(): void {
  if (!video || !video.paused) return;
  playPromise = video.play().catch(() => {});
}

function onCanPlay(): void {
  if (pendingPlay) {
    pendingPlay = false;
    _play();
  }
  emit();
}

function onEnded(): void {
  _didJustFinish = true;
  emit();
}

export function register(el: HTMLVideoElement): void {
  video = el;
  el.volume = currentVolume;
  el.addEventListener('canplay', onCanPlay);
  el.addEventListener('timeupdate', emit);
  el.addEventListener('playing', emit);
  el.addEventListener('pause', emit);
  el.addEventListener('waiting', emit);
  el.addEventListener('durationchange', emit);
  el.addEventListener('seeked', emit);
  el.addEventListener('ended', onEnded);

  if (pendingSeek !== null) {
    const seekTarget = pendingSeek;
    pendingSeek = null;
    if (el.readyState >= 1) {
      el.currentTime = seekTarget / 1000;
    } else {
      const onMeta = () => {
        el.currentTime = seekTarget / 1000;
        el.removeEventListener('loadedmetadata', onMeta);
      };
      el.addEventListener('loadedmetadata', onMeta);
    }
  }

  if (pendingPlay) {
    pendingPlay = false;
    _play();
  }
}

export function unregister(): void {
  if (video) {
    video.removeEventListener('canplay', onCanPlay);
    video.removeEventListener('timeupdate', emit);
    video.removeEventListener('playing', emit);
    video.removeEventListener('pause', emit);
    video.removeEventListener('waiting', emit);
    video.removeEventListener('durationchange', emit);
    video.removeEventListener('seeked', emit);
    video.removeEventListener('ended', onEnded);
    video = null;
  }
  playPromise = null;
  pendingPlay = false;
  pendingSeek = null;
}

export function getElement(): HTMLVideoElement | null {
  return video;
}

export function play(): void {
  if (!video || video.readyState < 1) {
    pendingPlay = true;
    return;
  }
  _play();
}

export function pause(): void {
  pendingPlay = false;
  const doPause = () => { if (video && !video.ended) video.pause(); };
  if (playPromise) {
    playPromise.then(doPause).catch(() => {});
    playPromise = null;
  } else {
    doPause();
  }
}

export function seekTo(ms: number): void {
  if (video) {
    video.currentTime = ms / 1000;
  } else {
    pendingSeek = ms;
  }
}

export function setVolume(v: number): void {
  currentVolume = v;
  if (video) video.volume = v;
}

export function getCurrentTime(): number {
  return video?.currentTime ?? 0;
}

export function addStatusListener(listener: StatusListener): { remove: () => void } {
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) };
}
