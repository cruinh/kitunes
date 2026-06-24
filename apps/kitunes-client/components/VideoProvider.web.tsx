import { useEffect, useRef } from 'react';
import Hls from 'hls.js';
import * as videoPlayer from '../lib/videoPlayer';
import { usePlaybackStore } from '../store/playbackStore';

// Keeps a single <video> element alive for the app lifetime. VideoPlayer.web.tsx
// physically moves it into the visible Now Playing container while mounted; on
// unmount it moves back here (hidden, 0×0) so playback continues uninterrupted.

let hlsInstance: Hls | null = null;
let loadedUrl: string | null = null;

// Called by VideoPlayer.web.tsx when the effective URL changes (new item, HLS
// track switch, error recovery). Safe to call with the same URL — it's a no-op.
export function loadVideoUrl(url: string, startPosition = 0): void {
  if (url === loadedUrl) return;
  loadedUrl = url;

  const el = videoPlayer.getElement();
  if (!el) return;

  hlsInstance?.destroy();
  hlsInstance = null;

  const shouldAutoPlay = usePlaybackStore.getState().status === 'playing';

  if (url.endsWith('.m3u8')) {
    if (Hls.isSupported()) {
      const h = new Hls({ enableWorker: false, startPosition });
      hlsInstance = h;
      h.loadSource(url);
      h.attachMedia(el);
      if (shouldAutoPlay) {
        h.once(Hls.Events.MANIFEST_PARSED, () => { videoPlayer.play(); });
      }
    } else {
      // Safari has native HLS
      el.src = url;
      if (startPosition > 0) el.currentTime = startPosition;
      if (shouldAutoPlay) videoPlayer.play();
    }
  } else {
    el.src = url;
    if (startPosition > 0) el.currentTime = startPosition;
    if (shouldAutoPlay) videoPlayer.play();
  }
}

export function getHlsInstance(): Hls | null {
  return hlsInstance;
}

export function VideoProvider() {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    videoPlayer.register(el);

    // Load initial URL if a video is already queued when the provider mounts.
    const { queue, currentIndex } = usePlaybackStore.getState();
    const current = queue[currentIndex];
    if (current?.type === 'video' && current._playbackUrl) {
      loadVideoUrl(current._playbackUrl);
    }

    return () => {
      hlsInstance?.destroy();
      hlsInstance = null;
      loadedUrl = null;
      videoPlayer.unregister();
    };
  }, []);

  // Hidden wrapper — VideoPlayer.web.tsx moves the <video> out of here when
  // the Now Playing modal is open, and returns it here when it closes.
  return (
    // @ts-ignore — web-only div in a non-JSX-typed environment
    <div id="video-provider-wrapper" style={{ position: 'fixed', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      {/* @ts-ignore */}
      <video
        ref={videoRef}
        crossOrigin="anonymous"
        controls={false}
        style={{ width: 0, height: 0 }}
      />
    </div>
  );
}
