import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Hls from 'hls.js';
import * as videoPlayerLib from '../lib/videoPlayer';
import { loadVideoUrl, getHlsInstance } from './VideoProvider.web';

type Props = {
  url: string;
  subtitleUrl?: string;
  startPosition?: number;
  onHlsError?: () => void;
};

const SPEEDS = [0.5, 1.0, 1.25, 1.5, 2.0];

export function VideoPlayer({ url, subtitleUrl, startPosition = 0, onHlsError }: Props) {
  const containerRef = useRef<View>(null);
  const [decodeError, setDecodeError] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [speed, setSpeed] = useState(1.0);
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);

  const onHlsErrorRef = useRef(onHlsError);
  useEffect(() => { onHlsErrorRef.current = onHlsError; }, [onHlsError]);

  // Load the URL into the persistent video element whenever it changes.
  useEffect(() => {
    loadVideoUrl(url, startPosition);
  }, [url]);

  // Wire HLS fatal error callback into the persistent HLS instance.
  // Re-binds after each loadVideoUrl call since that creates a new Hls instance.
  useEffect(() => {
    const h = getHlsInstance();
    if (!h) return;
    const handler = (_: string, data: any) => {
      if (data.fatal) onHlsErrorRef.current?.();
    };
    h.on(Hls.Events.ERROR, handler);
    return () => { h.off(Hls.Events.ERROR, handler); };
  }, [url]);

  // Physically move the persistent <video> DOM node into this container while
  // mounted, and return it to VideoProvider's hidden wrapper on unmount.
  useEffect(() => {
    const container = containerRef.current as unknown as HTMLElement | null;
    const videoEl = videoPlayerLib.getElement();
    const hiddenWrapper = document.getElementById('video-provider-wrapper');
    if (!container || !videoEl) return;

    // Apply visible styles for in-player rendering.
    videoEl.style.position = 'absolute';
    videoEl.style.inset = '0';
    videoEl.style.width = '100%';
    videoEl.style.height = '100%';
    videoEl.style.objectFit = 'contain';
    videoEl.style.backgroundColor = '#000';
    videoEl.style.display = 'block';
    videoEl.style.cursor = 'pointer';
    videoEl.style.opacity = '1';
    videoEl.style.pointerEvents = 'auto';
    container.appendChild(videoEl);

    const onError = () => setDecodeError(true);
    const onClick = () => {
      if (videoEl.paused || videoEl.ended) videoPlayerLib.play();
      else videoPlayerLib.pause();
    };
    const onContextMenu = (e: Event) => e.preventDefault();
    const onMouseEnter = () => setHovered(true);
    const onMouseLeave = () => { setHovered(false); setShowSpeedMenu(false); };
    videoEl.addEventListener('error', onError);
    videoEl.addEventListener('click', onClick);
    videoEl.addEventListener('contextmenu', onContextMenu);
    container.addEventListener('mouseenter', onMouseEnter);
    container.addEventListener('mouseleave', onMouseLeave);

    return () => {
      videoEl.removeEventListener('error', onError);
      videoEl.removeEventListener('click', onClick);
      videoEl.removeEventListener('contextmenu', onContextMenu);
      container.removeEventListener('mouseenter', onMouseEnter);
      container.removeEventListener('mouseleave', onMouseLeave);
      const wasPlaying = !videoEl.paused && !videoEl.ended;
      // Return to hidden wrapper so VideoProvider keeps it alive.
      videoEl.style.position = 'fixed';
      videoEl.style.width = '0';
      videoEl.style.height = '0';
      videoEl.style.opacity = '0';
      videoEl.style.pointerEvents = 'none';
      hiddenWrapper?.appendChild(videoEl);
      // Browser pauses the element when it moves to a 0×0 container — resume if
      // it was playing so the modal close doesn't interrupt playback.
      if (wasPlaying) videoPlayerLib.play();
    };
  }, []);

  // Subtitle track enforcement.
  useEffect(() => {
    const el = videoPlayerLib.getElement();
    if (!el) return;
    const setModes = () => {
      for (const track of Array.from(el.textTracks)) {
        track.mode = subtitleUrl ? 'showing' : 'disabled';
      }
    };
    setModes();
    el.textTracks.addEventListener('addtrack', setModes);
    return () => { el.textTracks.removeEventListener('addtrack', setModes); };
  }, [subtitleUrl]);

  // Subtitle track element — injected imperatively since we own the DOM node.
  useEffect(() => {
    const el = videoPlayerLib.getElement();
    if (!el) return;
    // Remove any existing subtitle tracks.
    for (const track of Array.from(el.querySelectorAll('track'))) {
      track.remove();
    }
    if (subtitleUrl) {
      const track = document.createElement('track');
      track.kind = 'subtitles';
      track.src = subtitleUrl;
      track.default = true;
      el.appendChild(track);
    }
  }, [subtitleUrl]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    const el = containerRef.current as unknown as HTMLElement;
    if (!el) return;
    if (document.fullscreenElement) {
      document.exitFullscreen();
    } else {
      el.requestFullscreen();
    }
  };

  const togglePip = async () => {
    const el = videoPlayerLib.getElement();
    if (!el) return;
    if (document.pictureInPictureElement) {
      await document.exitPictureInPicture();
    } else {
      await el.requestPictureInPicture();
    }
  };

  const applySpeed = (s: number) => {
    setSpeed(s);
    setShowSpeedMenu(false);
    const el = videoPlayerLib.getElement();
    if (el) el.playbackRate = s;
  };

  const takeSnapshot = () => {
    const video = videoPlayerLib.getElement();
    if (!video) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) return;
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `snapshot-${Date.now()}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
      }, 'image/png');
    } catch (e) {
      console.error('Snapshot failed:', e);
    }
  };

  const btnStyle: React.CSSProperties = {
    background: 'rgba(0,0,0,0.55)',
    border: 'none',
    borderRadius: 6,
    color: '#fff',
    cursor: 'pointer',
    fontSize: 13,
    padding: '5px 10px',
    lineHeight: 1.4,
  };

  return (
    <View
      ref={containerRef}
      className="flex-1 bg-[#000]"
      style={{ position: 'relative' } as any}
    >
      {hovered && !decodeError && (
        // @ts-ignore
        <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 10 }}>
          {showSpeedMenu && (
            // @ts-ignore
            <div
              style={{
                position: 'absolute',
                bottom: 48,
                right: 12,
                background: 'rgba(20,20,20,0.92)',
                borderRadius: 8,
                padding: '4px 0',
                display: 'flex',
                flexDirection: 'column',
                minWidth: 80,
                pointerEvents: 'auto',
              }}
            >
              {SPEEDS.map((s) => (
                // @ts-ignore
                <button
                  key={s}
                  onClick={() => applySpeed(s)}
                  style={{
                    ...btnStyle,
                    background: s === speed ? 'rgba(255,255,255,0.15)' : 'transparent',
                    borderRadius: 0,
                    textAlign: 'center',
                    padding: '6px 16px',
                  }}
                >
                  {s === 1.0 ? '1×' : `${s}×`}
                </button>
              ))}
            </div>
          )}

          {/* @ts-ignore */}
          <div style={{ position: 'absolute', bottom: 12, right: 12, display: 'flex', gap: 6, pointerEvents: 'auto' }}>
            {/* @ts-ignore */}
            <button onClick={() => setShowSpeedMenu((v) => !v)} style={btnStyle} title="Playback speed">
              {speed === 1.0 ? '1×' : `${speed}×`}
            </button>
            {/* @ts-ignore */}
            <button onClick={takeSnapshot} style={btnStyle} title="Save snapshot">
              &#128247;
            </button>
            {/* @ts-ignore */}
            <button onClick={togglePip} style={btnStyle} title="Picture in Picture">
              &#x29c9;
            </button>
            {/* @ts-ignore */}
            <button onClick={toggleFullscreen} style={btnStyle} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
              {isFullscreen ? '⊠' : '⛶'}
            </button>
          </div>
        </div>
      )}

      {decodeError && (
        // @ts-ignore
        <div style={{ position: 'absolute', inset: 0, zIndex: 10, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 32, gap: 12, backgroundColor: '#000' }}>
          {/* @ts-ignore */}
          <span style={{ color: '#fff', fontSize: 20, fontWeight: 600, textAlign: 'center' }}>Can't play this file directly</span>
          {/* @ts-ignore */}
          <span style={{ color: '#888', fontSize: 14, textAlign: 'center', lineHeight: '1.5' }}>
            This file format isn't supported by your browser.<br />
            Go back to the item and use Prepare for Playback to transcode it first.
          </span>
        </div>
      )}
    </View>
  );
}
