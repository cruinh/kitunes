import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, Text, View } from 'react-native';

import type { MediaItem } from '../lib/types';
import type { LibraryColWidths } from '../store/uiStore';
import { useColors } from '../lib/useColors';
import { displayTitle } from '../lib/displayTitle';
import { CoverArt } from './CoverArt';
import { accent, danger } from '@/lib/tokens';
import StandardButton from './StandardButton';

// Shared layout constants — imported by LibraryColumnHeader to align headers with rows.
export const COLS = {
  ROW_PAD: 16,
  COVER: 44,
  GAP: 12,
  TRACK: 36,
  ALBUM: 180,
  ALBUM_ARTIST: 130,
  VIDEO_TYPE: 100,
  TYPE: 52,
  DURATION: 44,
  ACTIONS: 52,
};

type Props = {
  item: MediaItem;
  onPress: () => void;
  onActions: () => void;
  onFavorite?: () => void;
  typeFilter?: 'all' | 'audio' | 'video' | 'video-tv';
  selecting?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  pathLabel?: string;
  colWidths?: LibraryColWidths;
};

function formatDuration(seconds: number | null): string {
  if (seconds == null) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function titleSubtitle(item: MediaItem, typeFilter: 'all' | 'audio' | 'video' | 'video-tv'): string | null {
  if (typeFilter === 'video-tv') {
    return null;
  }
  if (typeFilter === 'video') {
    const vm = item.video_metadata;
    if (vm?.season != null && vm.episode != null)
      return `S${String(vm.season).padStart(2, '0')} E${String(vm.episode).padStart(2, '0')}`;
    return null;
  }
  return item.artist ?? null;
}

export function MediaListItem({
  item, onPress, onActions, onFavorite,
  typeFilter = 'all', selecting, selected, onSelect, pathLabel, colWidths,
}: Props) {
  const colors = useColors();
  const subtitle = pathLabel !== undefined ? (pathLabel || null) : titleSubtitle(item, typeFilter);
  const albumW = colWidths?.album ?? COLS.ALBUM;
  const albumArtistW = colWidths?.albumArtist ?? COLS.ALBUM_ARTIST;
  const videoTypeW = colWidths?.videoType ?? COLS.VIDEO_TYPE;

  return (
    <Pressable className="flex-row items-center px-4 py-2.5 gap-3" onPress={selecting ? onSelect : onPress}>
      {selecting && (
        <View className={`w-[22px] h-[22px] rounded-full border-2 items-center justify-center border-border ${selected ? 'bg-accent border-accent' : ''}`}>
          {selected && <FontAwesome name="check" size={11} color="#fff" />}
        </View>
      )}

      <CoverArt id={item.id} size={COLS.COVER} />

      <View className="flex-1">
        <Text className="text-base font-medium text-text" numberOfLines={1}>
          {displayTitle(item)}
        </Text>
        {subtitle ? (
          <Text className="text-sm mt-0.5 text-text-secondary" numberOfLines={1}>{subtitle}</Text>
        ) : null}
      </View>

      {typeFilter === 'audio' && (
        <>
          <Text className="text-sm text-center text-text-secondary" style={{ width: COLS.TRACK }} numberOfLines={1}>
            {item.audio_metadata?.track_number != null ? String(item.audio_metadata.track_number) : ''}
          </Text>
          <Text className="text-sm text-center text-text-secondary" style={{ width: COLS.TRACK }} numberOfLines={1}>
            {item.audio_metadata?.disc_number != null ? String(item.audio_metadata.disc_number) : ''}
          </Text>
          <Text className="text-sm pl-2 text-text-secondary" style={{ width: albumW }} numberOfLines={1}>
            {item.album ?? ''}
          </Text>
          <Text className="text-sm pl-2 text-text-secondary" style={{ width: albumArtistW }} numberOfLines={1}>
            {item.audio_metadata?.album_artist ?? item.artist ?? ''}
          </Text>
        </>
      )}
      {typeFilter === 'video' && (
        <Text className="text-sm pl-2 text-text-secondary" style={{ width: videoTypeW }} numberOfLines={1}>
          {item.video_metadata?.video_type ?? ''}
        </Text>
      )}
      {typeFilter === 'video-tv' && (
        <>
          <Text className="text-sm pl-2 text-text-secondary" style={{ width: albumW }} numberOfLines={1}>
            {item.video_metadata?.series ?? ''}
          </Text>
          <Text className="text-sm text-center text-text-secondary" style={{ width: COLS.TRACK }} numberOfLines={1}>
            {item.video_metadata?.season != null ? String(item.video_metadata.season) : ''}
          </Text>
          <Text className="text-sm text-center text-text-secondary" style={{ width: COLS.TRACK }} numberOfLines={1}>
            {item.video_metadata?.episode != null ? String(item.video_metadata.episode) : ''}
          </Text>
        </>
      )}
      {typeFilter === 'all' && (
        <Text
          className="text-2xs uppercase text-right text-text-dim"
          style={{ width: COLS.TYPE, letterSpacing: 0.5 }}
          numberOfLines={1}
        >
          {item.type === 'audio' ? 'Audio' : 'Video'}
        </Text>
      )}

      <Text className="text-sm text-right text-text-secondary" style={{ width: COLS.DURATION }}>
        {formatDuration(item.duration)}
      </Text>

      {selecting ? (
        <View style={{ width: COLS.ACTIONS }} />
      ) : (
        <View className="flex-row items-center justify-end gap-2" style={{ width: COLS.ACTIONS }}>
          {onFavorite && (
            <StandardButton
              icon={{ name: item.is_favorite ? 'heart' : 'heart-o', size: 15, color: item.is_favorite ? danger : colors.iconSecondary }}
              onPress={onFavorite}
            />
          )}
          <StandardButton
            icon={{ name: 'ellipsis-h', size: 16, color: colors.iconSecondary }}
            onPress={onActions}
          />
        </View>
      )}
    </Pressable>
  );
}
