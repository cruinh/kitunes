import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, Text, View } from 'react-native';

import { COLS } from './MediaListItem';
import type { LibraryColWidths } from '../store/uiStore';
import { accent } from '@/lib/tokens';

export type SortCol = 'title' | 'track_number' | 'disc_number' | 'album' | 'album_artist' | 'video_type' | 'type' | 'series' | 'season' | 'episode';
export type SortDir = 'asc' | 'desc';

type Props = {
  typeFilter: 'all' | 'audio' | 'video' | 'video-tv';
  sortCol: SortCol | null;
  sortDir: SortDir;
  onSort: (col: SortCol) => void;
  colWidths?: LibraryColWidths;
  onResizeCol?: (col: keyof LibraryColWidths, width: number) => void;
};

function startResize(
  col: keyof LibraryColWidths,
  startWidth: number,
  startX: number,
  onResize: (col: keyof LibraryColWidths, w: number) => void,
) {
  if (typeof document === 'undefined') return;
  const onMove = (e: MouseEvent) => {
    onResize(col, Math.max(60, startWidth - (e.clientX - startX)));
  };
  const onUp = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

function ResizeHandle({ col, width, onResizeCol }: {
  col: keyof LibraryColWidths;
  width: number;
  onResizeCol: (col: keyof LibraryColWidths, w: number) => void;
}) {
  return (
    <View
      className="absolute items-center justify-center z-10"
      style={{ left: -7, top: -4, bottom: -4, width: 14, cursor: 'col-resize' } as any}
      {...{
        onMouseDown: (e: any) => {
          e.preventDefault();
          e.stopPropagation();
          startResize(col, width, e.clientX, onResizeCol);
        },
      } as any}
    >
      <View className="w-0.5 rounded-sm flex-1 opacity-40 bg-border" />
    </View>
  );
}

function SortLabel({
  label, col, sortCol, sortDir, onSort, width, flex, centered,
  resizeCol, resizeWidth, onResizeCol,
}: {
  label: string;
  col: SortCol;
  sortCol: SortCol | null;
  sortDir: SortDir;
  onSort: (col: SortCol) => void;
  width?: number;
  flex?: number;
  centered?: boolean;
  resizeCol?: keyof LibraryColWidths;
  resizeWidth?: number;
  onResizeCol?: (col: keyof LibraryColWidths, w: number) => void;
}) {
  const active = sortCol === col;
  return (
    <Pressable
      onPress={() => onSort(col)}
      className={`flex-row items-center overflow-visible ${centered ? 'justify-center' : ''} ${resizeCol != null ? 'pl-2' : ''}`}
      style={[
        width != null ? { width } : undefined,
        flex != null ? { flex } : undefined,
        { gap: 3 },
      ]}
      hitSlop={4}
    >
      <Text
        className={`text-2xs font-semibold uppercase ${active ? 'text-accent' : 'text-text-dim'}`}
        style={{ letterSpacing: 0.5 }}
        numberOfLines={1}
      >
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
      {resizeCol != null && resizeWidth != null && onResizeCol && (
        <ResizeHandle col={resizeCol} width={resizeWidth} onResizeCol={onResizeCol} />
      )}
    </Pressable>
  );
}

export function LibraryColumnHeader({ typeFilter, sortCol, sortDir, onSort, colWidths, onResizeCol }: Props) {
  const albumW = colWidths?.album ?? COLS.ALBUM;
  const albumArtistW = colWidths?.albumArtist ?? COLS.ALBUM_ARTIST;
  const videoTypeW = colWidths?.videoType ?? COLS.VIDEO_TYPE;

  return (
    <View className="flex-row items-center px-4 py-1 gap-3 border-b border-hairline border-border bg-background-secondary">
      <View style={{ width: COLS.COVER }} />

      <SortLabel label="Title" col="title" flex={1} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />

      {typeFilter === 'audio' && (
        <>
          <SortLabel label="#" col="track_number" width={COLS.TRACK} sortCol={sortCol} sortDir={sortDir} onSort={onSort} centered />
          <SortLabel label="D#" col="disc_number" width={COLS.TRACK} sortCol={sortCol} sortDir={sortDir} onSort={onSort} centered />
          <SortLabel
            label="Album" col="album" width={albumW}
            sortCol={sortCol} sortDir={sortDir} onSort={onSort}
            resizeCol="album" resizeWidth={albumW} onResizeCol={onResizeCol}
          />
          <SortLabel
            label="Artist" col="album_artist" width={albumArtistW}
            sortCol={sortCol} sortDir={sortDir} onSort={onSort}
            resizeCol="albumArtist" resizeWidth={albumArtistW} onResizeCol={onResizeCol}
          />
        </>
      )}
      {typeFilter === 'video' && (
        <SortLabel
          label="Type" col="video_type" width={videoTypeW}
          sortCol={sortCol} sortDir={sortDir} onSort={onSort}
          resizeCol="videoType" resizeWidth={videoTypeW} onResizeCol={onResizeCol}
        />
      )}
      {typeFilter === 'video-tv' && (
        <>
          <SortLabel
            label="Series" col="series" width={albumW}
            sortCol={sortCol} sortDir={sortDir} onSort={onSort}
            resizeCol="album" resizeWidth={albumW} onResizeCol={onResizeCol}
          />
          <SortLabel label="S" col="season" width={COLS.TRACK} sortCol={sortCol} sortDir={sortDir} onSort={onSort} centered />
          <SortLabel label="Ep" col="episode" width={COLS.TRACK} sortCol={sortCol} sortDir={sortDir} onSort={onSort} centered />
        </>
      )}
      {typeFilter === 'all' && (
        <SortLabel label="Type" col="type" width={COLS.TYPE} sortCol={sortCol} sortDir={sortDir} onSort={onSort} />
      )}

      <Text className="text-2xs font-semibold uppercase text-right text-text-dim" style={{ width: COLS.DURATION, letterSpacing: 0.5 }} numberOfLines={1}>⏱</Text>
      <Text className="text-2xs font-semibold uppercase text-center text-text-dim" style={{ width: COLS.ACTIONS, letterSpacing: 0.5 }} numberOfLines={1}>♥</Text>
    </View>
  );
}
