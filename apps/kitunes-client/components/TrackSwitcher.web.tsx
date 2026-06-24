import { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { accent } from '../lib/tokens';
import type { MediaStreamRecord } from '../lib/types';

function streamLabel(s: MediaStreamRecord): string {
  const parts: string[] = [];
  if (s.language) parts.push(s.language.toUpperCase());
  if (s.title) parts.push(s.title);
  if (parts.length === 0) parts.push(`Track ${s.type_index + 1}`);
  return parts.join(' · ');
}

function useWheelScroll(ref: React.RefObject<ScrollView>) {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = (ref.current as any)?.getScrollableNode?.();
    if (!node) return;
    const handler = (e: WheelEvent) => { e.preventDefault(); node.scrollLeft += e.deltaY; };
    node.addEventListener('wheel', handler, { passive: false });
    return () => node.removeEventListener('wheel', handler);
  }, [ref]);
}

type Props = {
  audioTracks: MediaStreamRecord[];
  subtitleTracks: MediaStreamRecord[];
  /** Image-based or styled subtitle tracks (PGS, ASS etc.) — selecting one restarts the session with burn-in. */
  imageSubs?: MediaStreamRecord[];
  /** Absolute stream index of the active audio track, or null for FFmpeg default. */
  activeAudioIndex: number | null;
  /** Absolute stream index of the active subtitle track, or null for none. */
  activeSubtitleIndex: number | null;
  /** Absolute stream index of the burn-in subtitle, or null for none. */
  activeBurnSubtitleIndex?: number | null;
  onSwitchAudio: (streamIndex: number) => void;
  onSwitchSubtitle: (streamIndex: number | null) => void;
  onSwitchBurnSubtitle?: (streamIndex: number | null) => void;
  switchingAudio: boolean;
  switchingBurnSubtitle?: boolean;
};

export function TrackSwitcher({
  audioTracks,
  subtitleTracks,
  imageSubs = [],
  activeAudioIndex,
  activeSubtitleIndex,
  activeBurnSubtitleIndex = null,
  onSwitchAudio,
  onSwitchSubtitle,
  onSwitchBurnSubtitle,
  switchingAudio,
  switchingBurnSubtitle = false,
}: Props) {
  const audioScrollRef = useRef<ScrollView>(null);
  const subtitleScrollRef = useRef<ScrollView>(null);
  useWheelScroll(audioScrollRef);
  useWheelScroll(subtitleScrollRef);

  const showAudio = audioTracks.length >= 1;
  const showSubtitles = subtitleTracks.length > 0 || imageSubs.length > 0;

  if (!showAudio && !showSubtitles) return null;

  const subtitleItems: { key: string; label: string; active: boolean; onPress: () => void; restarting?: boolean }[] = [
    {
      key: 'off',
      label: 'Off',
      active: activeSubtitleIndex === null && activeBurnSubtitleIndex === null,
      onPress: () => { onSwitchSubtitle(null); onSwitchBurnSubtitle?.(null); },
    },
    ...subtitleTracks.map((t) => ({
      key: String(t.stream_index),
      label: streamLabel(t),
      active: t.stream_index === activeSubtitleIndex,
      onPress: () => onSwitchSubtitle(t.stream_index),
    })),
    ...imageSubs.map((t) => ({
      key: `burn-${t.stream_index}`,
      label: `${streamLabel(t)} · burn in`,
      active: t.stream_index === activeBurnSubtitleIndex,
      restarting: t.stream_index === activeBurnSubtitleIndex ? false : switchingBurnSubtitle,
      onPress: () => onSwitchBurnSubtitle?.(t.stream_index),
    })),
  ];

  return (
    <View className="border-t border-hairline border-border px-3 py-2 flex-row items-center">
      {showAudio && (
        <View className="flex-row items-center gap-2 shrink-0 max-w-[50%]">
          <Text className="text-xs font-semibold uppercase tracking-[0.4px] shrink-0 text-text-secondary">Audio</Text>
          {switchingAudio ? (
            <ActivityIndicator size="small" color={accent} />
          ) : (
            <ScrollView
              ref={audioScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ flexDirection: 'row' }}
              style={{ flexShrink: 1 }}
            >
              <View className="flex-row border border-hairline border-border rounded-md overflow-hidden">
                {audioTracks.map((t, i) => {
                  const active = t.stream_index === activeAudioIndex ||
                    (activeAudioIndex === null && t.type_index === 0);
                  const isLast = i === audioTracks.length - 1;
                  return (
                    <Pressable
                      key={t.stream_index}
                      className={`px-2.5 py-[5px]${active ? ' bg-accent' : ''}${!isLast ? ' border-r border-hairline border-border' : ''}`}
                      onPress={() => onSwitchAudio(t.stream_index)}
                      disabled={active}
                    >
                      <Text className={`text-xs font-medium${active ? ' text-white' : ' text-text-secondary'}`}>
                        {streamLabel(t)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}
        </View>
      )}

      {showAudio && showSubtitles && (
        <View className="w-px self-stretch mx-2 bg-border shrink-0" />
      )}

      {showSubtitles && (
        <View className="flex-row items-center gap-2 flex-1 min-w-0">
          <Text className="text-xs font-semibold uppercase tracking-[0.4px] shrink-0 text-text-secondary">Subtitles</Text>
          <ScrollView
            ref={subtitleScrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row' }}
            style={{ flexShrink: 1 }}
          >
            <View className="flex-row border border-hairline border-border rounded-md overflow-hidden">
              {subtitleItems.map((item, i) => {
                const isLast = i === subtitleItems.length - 1;
                return (
                  <Pressable
                    key={item.key}
                    className={`px-2.5 py-[5px] flex-row items-center gap-1.5${item.active ? ' bg-accent' : ''}${!isLast ? ' border-r border-hairline border-border' : ''}`}
                    onPress={item.onPress}
                    disabled={item.active || item.restarting}
                  >
                    {item.restarting && <ActivityIndicator size="small" color={accent} />}
                    <Text className={`text-xs font-medium${item.active ? ' text-white' : ' text-text-secondary'}`}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}
    </View>
  );
}
