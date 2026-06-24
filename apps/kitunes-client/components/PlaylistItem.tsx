import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, Text, View } from 'react-native';

import type { MediaItem } from '@/lib/types';
import { useColors } from '../lib/useColors';
import { displayTitle } from '../lib/displayTitle';
import { CoverArt } from './CoverArt';
import { PCOLS } from './PlaylistColumnHeader';
import { accent, danger } from '@/lib/tokens';

type Props = {
  item: MediaItem;
  /** 1-based position of this item in the canonical playlist order. */
  positionNumber: number;
  isAudioOnly: boolean;
  /** When true: show drag handle and spread drag listeners. When false: show position number. */
  isDragEnabled: boolean;
  onPlay: () => void;
  onNavigate: () => void;
  onRemove: () => void;
  removeDisabled?: boolean;
  /** Pointer event listeners from dnd-kit useSortable — applied to the drag handle. */
  dragListeners?: Record<string, unknown>;
  /** Accessibility attributes from dnd-kit useSortable — applied to the drag handle. */
  dragAttributes?: Record<string, unknown>;
  selecting?: boolean;
  selected?: boolean;
  onSelect?: () => void;
};

function formatDuration(seconds: number | null): string {
  if (seconds == null) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function PlaylistItem({
  item,
  positionNumber,
  isAudioOnly,
  isDragEnabled,
  onPlay,
  onNavigate,
  onRemove,
  removeDisabled,
  dragListeners,
  dragAttributes,
  selecting,
  selected,
  onSelect,
}: Props) {
  const colors = useColors();

  return (
    <Pressable
      className="flex-row items-center border-b border-hairline border-border"
      style={{ paddingHorizontal: PCOLS.ROW_PAD, paddingVertical: 10, gap: PCOLS.GAP }}
      onPress={selecting ? onSelect : undefined}
    >
      {selecting ? (
        <View
          className={`items-center justify-center${selected ? ' bg-accent border-accent' : ' border-border'}`}
          style={{ width: PCOLS.DRAG_ORDER, height: PCOLS.DRAG_ORDER, borderRadius: PCOLS.DRAG_ORDER / 2, borderWidth: 2 }}
        >
          {selected && <FontAwesome name="check" size={11} color="#fff" />}
        </View>
      ) : (
        <View style={{ width: PCOLS.DRAG_ORDER }} className="flex-row items-center">
          <Text className="flex-1 text-center text-xs text-text-dim" numberOfLines={1}>
            {positionNumber}
          </Text>
          {isDragEnabled && (
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            <View {...(dragListeners as any)} {...(dragAttributes as any)} className="items-center p-1">
              <FontAwesome name="bars" size={12} color={colors.iconSecondary} />
            </View>
          )}
        </View>
      )}

      <CoverArt id={item.id} size={PCOLS.COVER} />

      <Pressable onPress={onPlay} hitSlop={8} style={{ width: PCOLS.PLAY }} className="items-center">
        <FontAwesome name="play-circle" size={24} color={accent} />
      </Pressable>

      <Pressable className="flex-1" onPress={selecting ? onSelect : onNavigate}>
        <Text className="text-base font-medium text-text" numberOfLines={1}>
          {displayTitle(item)}
        </Text>
      </Pressable>

      <Text className="text-2xs uppercase tracking-[0.5px] text-right text-text-dim" style={{ width: PCOLS.TYPE }} numberOfLines={1}>
        {item.type === 'audio' ? 'Audio' : 'Video'}
      </Text>

      <Text className="text-sm text-right text-text-secondary" style={{ width: PCOLS.DURATION }}>
        {formatDuration(item.duration)}
      </Text>

      {isAudioOnly && (
        <>
          <Text className="text-sm text-right text-text-secondary" style={{ width: PCOLS.DISC }} numberOfLines={1}>
            {item.audio_metadata?.disc_number != null ? String(item.audio_metadata.disc_number) : ''}
          </Text>
          <Text className="text-sm text-center text-text-secondary" style={{ width: PCOLS.TRACK }} numberOfLines={1}>
            {item.audio_metadata?.track_number != null ? String(item.audio_metadata.track_number) : ''}
          </Text>
          <Text className="text-sm text-text-secondary" style={{ width: PCOLS.ALBUM }} numberOfLines={1}>
            {item.album ?? ''}
          </Text>
          <Text className="text-sm text-text-secondary" style={{ width: PCOLS.ARTIST }} numberOfLines={1}>
            {item.audio_metadata?.album_artist ?? item.artist ?? ''}
          </Text>
        </>
      )}

      {!selecting && (
        <Pressable onPress={onRemove} hitSlop={8} style={{ width: PCOLS.REMOVE }} className="items-center p-1" disabled={removeDisabled}>
          <FontAwesome name="trash" size={14} color={danger} />
        </Pressable>
      )}
    </Pressable>
  );
}
