import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, Text, View } from 'react-native';
import { accent } from '../lib/tokens';

export type PlaylistSortCol = 'position' | 'title' | 'type' | 'disc_number' | 'track_number' | 'album' | 'artist';
export type PlaylistSortDir = 'asc' | 'desc';

// Shared layout constants — imported by PlaylistItem to keep header/row alignment.
export const PCOLS = {
  ROW_PAD: 12,
  GAP: 10,
  DRAG_ORDER: 34,  // drag handle OR position number
  COVER: 40,
  PLAY: 32,
  TYPE: 52,
  DURATION: 48,
  DISC: 36,
  TRACK: 36,
  ALBUM: 130,
  ARTIST: 110,
  REMOVE: 28,
};

type Props = {
  isAudioOnly: boolean;
  sortCol: PlaylistSortCol;
  sortDir: PlaylistSortDir;
  onSort: (col: PlaylistSortCol) => void;
};

function SortLabel({ label, col, sortCol, sortDir, onSort, width, flex, centered }: {
  label: string;
  col: PlaylistSortCol;
  sortCol: PlaylistSortCol;
  sortDir: PlaylistSortDir;
  onSort: (col: PlaylistSortCol) => void;
  width?: number;
  flex?: number;
  centered?: boolean;
}) {
  const active = sortCol === col;
  return (
    <Pressable
      onPress={() => onSort(col)}
      className="flex-row items-center gap-[3px]"
      style={{
        ...(width != null ? { width } : {}),
        ...(flex != null ? { flex } : {}),
        ...(centered ? { justifyContent: 'center' as const } : {}),
      }}
      hitSlop={4}
    >
      <Text className={`text-2xs font-semibold uppercase tracking-[0.5px]${active ? ' text-accent' : ' text-text-dim'}`} numberOfLines={1}>
        {label}
      </Text>
      {active && (
        <FontAwesome
          name={sortDir === 'asc' ? 'sort-asc' : 'sort-desc'}
          size={11}
          color={accent}
          style={{ marginTop: 1 }}
        />
      )}
    </Pressable>
  );
}

export function PlaylistColumnHeader({ isAudioOnly, sortCol, sortDir, onSort }: Props) {
  return (
    <View
      className="flex-row items-center border-b border-hairline border-border bg-background-secondary"
      style={{ paddingHorizontal: PCOLS.ROW_PAD, paddingVertical: 4, gap: PCOLS.GAP }}
    >
      <SortLabel label="#" col="position" width={PCOLS.DRAG_ORDER} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
      <View style={{ width: PCOLS.COVER }} />
      <View style={{ width: PCOLS.PLAY }} />
      <SortLabel label="Title" col="title" flex={1} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
      <SortLabel label="Type" col="type" width={PCOLS.TYPE} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
      <View style={{ width: PCOLS.DURATION }} />
      {isAudioOnly && (
        <>
          <SortLabel label="Disc" col="disc_number" width={PCOLS.DISC} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
          <SortLabel label="Trk" col="track_number" width={PCOLS.TRACK} sortCol={sortCol} sortDir={sortDir} onSort={onSort} centered />
          <SortLabel label="Album" col="album" width={PCOLS.ALBUM} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
          <SortLabel label="Artist" col="artist" width={PCOLS.ARTIST} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
        </>
      )}
      <View style={{ width: PCOLS.REMOVE }} />
    </View>
  );
}
