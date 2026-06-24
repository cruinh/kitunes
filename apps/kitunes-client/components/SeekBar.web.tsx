import { useRef, useState } from 'react';
import { View } from 'react-native';

type Props = {
  position: number; // ms
  duration: number; // ms
  onSeek: (ms: number) => void;
  bufferFraction?: number; // 0–1, shows secondary buffer indicator
};

export function SeekBar({ position, duration, onSeek, bufferFraction = 0 }: Props) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [localValue, setLocalValue] = useState(0);

  const storeValue = duration > 0 ? position / duration : 0;
  const displayValue = dragging ? localValue : storeValue;

  const getFraction = (e: React.PointerEvent): number => {
    if (!trackRef.current) return 0;
    const rect = trackRef.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };

  return (
    <View className="w-full">
      {/* @ts-ignore — div is a valid web element */}
      <div
        ref={trackRef}
        tabIndex={0}
        role="slider"
        aria-valuenow={Math.round(displayValue * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        onPointerDown={(e: React.PointerEvent<HTMLDivElement>) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          const v = getFraction(e);
          setDragging(true);
          setLocalValue(v);
        }}
        onPointerMove={(e: React.PointerEvent<HTMLDivElement>) => {
          if (!dragging) return;
          setLocalValue(getFraction(e));
        }}
        onPointerUp={(e: React.PointerEvent<HTMLDivElement>) => {
          if (!dragging) return;
          e.currentTarget.releasePointerCapture(e.pointerId);
          const v = getFraction(e);
          setDragging(false);
          onSeek(v * duration);
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLDivElement>) => {
          const step = Math.max(duration * 0.01, 1000);
          if (e.key === 'ArrowRight') onSeek(Math.min(duration, position + step));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, position - step));
        }}
        style={{
          position: 'relative',
          width: '100%',
          height: 20,
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          outline: 'none',
        } as React.CSSProperties}
      >
        {/* Track base */}
        {/* @ts-ignore */}
        <div style={{ position: 'absolute', left: 0, right: 0, height: 4, background: 'var(--color-seek-track)', borderRadius: 2 }} />
        {/* Buffer indicator */}
        {bufferFraction > 0 && (
          /* @ts-ignore */
          <div style={{ position: 'absolute', left: 0, height: 4, width: `${bufferFraction * 100}%`, background: 'var(--color-seek-buffer)', borderRadius: 2 }} />
        )}
        {/* Playback fill */}
        {/* @ts-ignore */}
        <div style={{ position: 'absolute', left: 0, height: 4, width: `${displayValue * 100}%`, background: 'var(--color-seek-fill)', borderRadius: 2 }} />
        {/* Thumb */}
        {/* @ts-ignore */}
        <div style={{
          position: 'absolute',
          left: `${displayValue * 100}%`,
          width: 12,
          height: 12,
          borderRadius: 6,
          background: 'var(--color-seek-fill)',
          transform: 'translateX(-50%)',
        } as React.CSSProperties} />
      </div>
    </View>
  );
}
