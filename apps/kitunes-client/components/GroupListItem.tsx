import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useState } from 'react';
import { Image, Platform, Pressable, Text, View } from 'react-native';

import { groupArtwork } from '@/lib/api';
import type { LibraryGroup } from '../lib/types';
import { useColors } from '../lib/useColors';
import { useGroupArtworkStore } from '@/store/groupArtworkStore';
import { COLS } from './MediaListItem';
import type { LibraryColWidths } from '../store/uiStore';
import { accent } from '@/lib/tokens';
import StandardButton from './StandardButton';

type Props = {
  group: LibraryGroup;
  onPress: () => void;
  onActions?: () => void;
  typeFilter?: 'all' | 'audio' | 'video' | 'video-tv' | 'groups';
  selecting?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  colWidths?: LibraryColWidths;
  // Web-only drag-and-drop
  isDragOver?: boolean;
  onDragStart?: () => void;
  onDragEnter?: () => void;
  onDragLeave?: () => void;
  onDrop?: () => void;
  onDragEnd?: () => void;
};

function GroupIcon({ groupId, hasCoverArt, contentType }: { groupId: number | null; hasCoverArt: boolean; contentType?: string }) {
  const colors = useColors();
  const storeVersion = useGroupArtworkStore((s) => s.versions[groupId ?? -1] ?? 0);
  const [imgError, setImgError] = useState(false);

  const badge =
    contentType === 'audio' ? 'music' :
    contentType === 'video' ? 'video-camera' :
    null;

  const showImage = groupId !== null && hasCoverArt && !imgError;

  if (showImage) {
    return (
      <View className="items-center justify-center" style={{ width: COLS.COVER, height: COLS.COVER }}>
        <Image
          source={{ uri: groupArtwork.url(groupId, storeVersion || undefined) }}
          style={{ width: COLS.COVER, height: COLS.COVER, borderRadius: 4 }}
          onError={() => setImgError(true)}
        />
      </View>
    );
  }

  return (
    <View className="items-center justify-center" style={{ width: COLS.COVER, height: COLS.COVER }}>
      <FontAwesome name="folder" size={20} color={colors.iconSecondary} />
      {badge && (
        <View className="absolute bottom-1 right-1 rounded w-3 h-3 items-center justify-center bg-icon-secondary">
          <FontAwesome name={badge} size={8} color="#fff" />
        </View>
      )}
    </View>
  );
}

export function GroupListItem({
  group, onPress, onActions, typeFilter = 'groups',
  selecting, selected, onSelect, colWidths,
  isDragOver, onDragStart, onDragEnter, onDragLeave, onDrop, onDragEnd,
}: Props) {
  const colors = useColors();
  const albumW = colWidths?.album ?? COLS.ALBUM;
  const albumArtistW = colWidths?.albumArtist ?? COLS.ALBUM_ARTIST;
  const videoTypeW = colWidths?.videoType ?? COLS.VIDEO_TYPE;
  const hasColumns = typeFilter !== 'groups';
  const isVideoTv = typeFilter === 'video-tv';

  const dragProps = Platform.OS === 'web' && onDragStart ? {
    draggable: true,
    onDragStart: (e: any) => { e.stopPropagation(); onDragStart(); },
    onDragEnter: (e: any) => { e.preventDefault(); e.stopPropagation(); onDragEnter?.(); },
    onDragOver: (e: any) => { e.preventDefault(); e.stopPropagation(); },
    onDragLeave: (e: any) => {
      if (e.currentTarget.contains?.(e.relatedTarget)) return;
      onDragLeave?.();
    },
    onDrop: (e: any) => { e.preventDefault(); e.stopPropagation(); onDrop?.(); },
    onDragEnd: (e: any) => { e.stopPropagation(); onDragEnd?.(); },
  } : {};

  return (
    <Pressable
      className={`flex-row items-center px-4 py-3.5 gap-3 ${isDragOver ? 'bg-[rgba(10,132,255,0.12)]' : ''}`}
      onPress={selecting ? onSelect : onPress}
      {...(dragProps as any)}
    >
      {selecting ? (
        <View className={`w-[22px] h-[22px] rounded-full border-2 items-center justify-center border-border ${selected ? 'bg-accent border-accent' : ''}`}>
          {selected && <FontAwesome name="check" size={11} color="#fff" />}
        </View>
      ) : (
        <GroupIcon groupId={group.id} hasCoverArt={!!group.has_cover_art} contentType={group.content_type} />
      )}

      <Text className="flex-1 text-base text-text" numberOfLines={1}>
        {group.name}
      </Text>

      {typeFilter === 'audio' && (
        <>
          <View style={{ width: COLS.TRACK }} />
          <View style={{ width: COLS.TRACK }} />
          <Text className="text-sm pl-2 text-text-secondary" style={{ width: albumW }} numberOfLines={1}>
            {group.agg_album ?? ''}
          </Text>
          <Text className="text-sm pl-2 text-text-secondary" style={{ width: albumArtistW }} numberOfLines={1}>
            {group.agg_artist ?? ''}
          </Text>
        </>
      )}

      {typeFilter === 'video' && (
        <Text className="text-sm pl-2 text-text-secondary" style={{ width: videoTypeW }} numberOfLines={1}>
          {group.agg_video_type ?? ''}
        </Text>
      )}
      {isVideoTv && (
        <>
          <Text className="text-sm pl-2 text-text-secondary" style={{ width: albumW }} numberOfLines={1}>
            {group.agg_series ?? ''}
          </Text>
          <Text className="text-sm text-center text-text-secondary" style={{ width: COLS.TRACK }} numberOfLines={1}>
            {group.agg_season ?? ''}
          </Text>
          <View style={{ width: COLS.TRACK }} />
        </>
      )}

      {typeFilter === 'all' && (
        <Text
          className="text-2xs uppercase text-right text-text-dim"
          style={{ width: COLS.TYPE, letterSpacing: 0.5 }}
          numberOfLines={1}
        >
          Group
        </Text>
      )}

      {hasColumns && <View style={{ width: COLS.DURATION }} />}

      {selecting ? (
        <View style={hasColumns ? { width: COLS.ACTIONS } : undefined} />
      ) : onActions ? (
        <View
          className={hasColumns ? 'flex-row items-center justify-end gap-2' : 'p-1'}
          style={hasColumns ? { width: COLS.ACTIONS } : undefined}
        >
          <StandardButton
            icon={{ name: 'ellipsis-h', size: 16, color: colors.iconSecondary }}
            onPress={onActions}
          />
        </View>
      ) : (
        <FontAwesome name="chevron-right" size={14} color={colors.iconSecondary} />
      )}
    </Pressable>
  );
}
