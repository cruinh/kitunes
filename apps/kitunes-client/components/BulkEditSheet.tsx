import { useEffect, useRef, useState } from 'react';
import { useQueryClient, useQuery } from '@tanstack/react-query';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { MediaItem, VideoType } from '../lib/types';
import { parseSeasonEpisode, sharedValue } from '../lib/bulkEditHelpers';
import { SegmentedControl } from './SegmentedControl';
import { TagInput } from './TagInput';
import { useColors } from '../lib/useColors';
import { BottomSheet } from './BottomSheet';
import { artwork as artworkApi, library as libraryApi, groups as groupsApi, chapters as chaptersApi } from '@/lib/api';
import { TmdbImagePickerSheet } from './TmdbImagePickerSheet';
import { useArtworkStore } from '@/store/artworkStore';

export type BulkEditFields = {
  // audio
  artist?: string;
  album?: string;
  genre?: string;
  album_artist?: string;
  disc_number?: string;
  tags?: string[];
  // video
  video_type?: string;
  rating?: string;
  series?: string;
  season?: string;
};

export type AutoFillItem = { id: number; season: number; episode: number };

type Props = {
  visible: boolean;
  items: MediaItem[];
  onClose: () => void;
  onSave: (fields: BulkEditFields) => void;
  isPending: boolean;
  isError: boolean;
  onAutoFill?: (items: AutoFillItem[]) => void;
  isAutoFillPending?: boolean;
  onBulkTmdb?: () => void;
  groupId?: number | null;
};

export function selectionType(items: MediaItem[]): 'audio' | 'video' | 'mixed' | null {
  if (items.length === 0) return null;
  if (items.every((i) => i.type === 'audio')) return 'audio';
  if (items.every((i) => i.type === 'video')) return 'video';
  return 'mixed';
}

function Field({ label, value, onChangeText, placeholder }: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
}) {
  const colors = useColors();
  return (
    <View className="gap-1.5">
      <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">{label}</Text>
      <TextInput
        className="border border-border rounded-lg px-3 py-2.5 text-[15px] text-text bg-background"
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ?? label}
        placeholderTextColor={colors.textDim}
        autoCapitalize="none"
        autoCorrect={false}
      />
    </View>
  );
}

type CoverArtState =
  | { phase: 'uploading'; done: number; total: number }
  | { phase: 'done'; count: number }
  | { phase: 'error'; done: number; failed: number; total: number };

type LyricsImportState =
  | { phase: 'importing'; done: number; total: number }
  | { phase: 'done'; found: number; total: number }
  | { phase: 'error'; done: number; total: number };

type MacroState =
  | { phase: 'running'; done: number; total: number }
  | { phase: 'done'; count: number }
  | { phase: 'error' };

type GenerateChaptersState =
  | { phase: 'running'; done: number; total: number }
  | { phase: 'done'; found: number; count: number }
  | { phase: 'error' };

const DISC_SUFFIX_RE = /^(.*?)\s*\(Disc\s*(\d+)\)\s*$/i;
const VIDEO_TYPES: VideoType[] = ['Movie', 'TV Episode', 'Other'];

export function BulkEditSheet({ visible, items, onClose, onSave, isPending, isError, onAutoFill, isAutoFillPending, onBulkTmdb, groupId }: Props) {
  const type = selectionType(items);
  const bumpVersion = useArtworkStore((s) => s.bumpVersion);
  const queryClient = useQueryClient();

  const [artist, setArtist] = useState('');
  const [album, setAlbum] = useState('');
  const [genre, setGenre] = useState('');
  const [albumArtist, setAlbumArtist] = useState('');
  const [discNumber, setDiscNumber] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagsChanged, setTagsChanged] = useState(false);
  const [videoType, setVideoType] = useState<VideoType | null>(null);
  const [rating, setRating] = useState('');
  const [series, setSeries] = useState('');
  const [season, setSeason] = useState('');
  const [coverArtState, setCoverArtState] = useState<CoverArtState | null>(null);
  const [lyricsImportState, setLyricsImportState] = useState<LyricsImportState | null>(null);
  const [fixDiscState, setFixDiscState] = useState<MacroState | null>(null);
  const [resetMetaState, setResetMetaState] = useState<MacroState | null>(null);
  const [groupByAlbumState, setGroupByAlbumState] = useState<MacroState | null>(null);
  const [generateChaptersState, setGenerateChaptersState] = useState<GenerateChaptersState | null>(null);
  const [imagePickerVisible, setImagePickerVisible] = useState(false);
  const macrosScrollRef = useRef<ScrollView>(null);
  const allTagsQuery = useQuery({ queryKey: ['all-tags'], queryFn: () => libraryApi.listAllTags(), enabled: visible && type !== null });

  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const node = (macrosScrollRef.current as any)?.getScrollableNode?.();
    if (!node) return;
    const handler = (e: WheelEvent) => { e.preventDefault(); node.scrollLeft += e.deltaY; };
    node.addEventListener('wheel', handler, { passive: false });
    return () => node.removeEventListener('wheel', handler);
  }, [visible]);

  const prevVisibleRef = useRef(false);
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;

    if (!visible) {
      if (wasVisible) {
        setCoverArtState(null); setLyricsImportState(null); setFixDiscState(null); setResetMetaState(null); setGroupByAlbumState(null); setGenerateChaptersState(null); setImagePickerVisible(false); setTagsChanged(false);
      }
      return;
    }
    if (!wasVisible) {
      if (items.length === 0) return;
      if (type === 'audio') {
        setArtist(sharedValue(items, (i) => i.artist));
        setAlbum(sharedValue(items, (i) => i.album));
        setGenre(sharedValue(items, (i) => i.audio_metadata?.genre));
        setAlbumArtist(sharedValue(items, (i) => i.audio_metadata?.album_artist));
        setDiscNumber(sharedValue(items, (i) => i.audio_metadata?.disc_number != null ? String(i.audio_metadata.disc_number) : null));
        const firstTags = items[0].tags ?? [];
        setTags(firstTags.filter((t) => items.every((i) => (i.tags ?? []).includes(t))));
        setTagsChanged(false);
      } else if (type === 'video') {
        const sharedType = sharedValue(items, (i) => i.video_metadata?.video_type);
        setVideoType(sharedType ? (sharedType as VideoType) : null);
        setRating(sharedValue(items, (i) => i.video_metadata?.rating));
        setSeries(sharedValue(items, (i) => i.video_metadata?.series));
        setSeason(sharedValue(items, (i) => i.video_metadata?.season != null ? String(i.video_metadata.season) : null));
        const firstTags = items[0].tags ?? [];
        setTags(firstTags.filter((t) => items.every((i) => (i.tags ?? []).includes(t))));
        setTagsChanged(false);
      }
    }
  }, [visible, items, type]);

  const invalidateLibraryQueries = () => {
    queryClient.invalidateQueries({ queryKey: ['library'] });
    queryClient.invalidateQueries({ queryKey: ['library-groups'] });
    queryClient.invalidateQueries({ queryKey: ['music-albums'] });
    queryClient.invalidateQueries({ queryKey: ['music-artists'] });
  };

  const handleSetCoverArt = () => {
    if (Platform.OS !== 'web') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const total = items.length;
      let done = 0;
      let failed = 0;
      setCoverArtState({ phase: 'uploading', done: 0, total });
      for (const item of items) {
        try {
          await artworkApi.update(item.id, file);
          bumpVersion(item.id);
          done++;
        } catch {
          failed++;
        }
        setCoverArtState({ phase: 'uploading', done, total });
      }
      if (failed === 0) {
        setCoverArtState({ phase: 'done', count: done });
      } else {
        setCoverArtState({ phase: 'error', done, failed, total });
      }
    };
    input.click();
  };

  const handleImportLyrics = async () => {
    const eligible = items.filter((i) => i.type === 'audio' && !i.has_timed_lyrics);
    if (eligible.length === 0) return;
    const total = eligible.length;
    let done = 0;
    let found = 0;
    setLyricsImportState({ phase: 'importing', done: 0, total });
    try {
      for (const item of eligible) {
        try {
          const result = await libraryApi.importTimedLyrics(item.id);
          if (result.found) found++;
        } catch {
          // individual failure — continue with remaining items
        }
        done++;
        setLyricsImportState({ phase: 'importing', done, total });
      }
      setLyricsImportState({ phase: 'done', found, total });
    } catch {
      setLyricsImportState({ phase: 'error', done, total });
    }
  };

  const handleFixDiscNumber = async () => {
    const eligible = items.filter((i) => i.type === 'audio' && i.album && DISC_SUFFIX_RE.test(i.album));
    if (eligible.length === 0) return;
    const total = eligible.length;
    let done = 0;
    setFixDiscState({ phase: 'running', done: 0, total });
    try {
      for (const item of eligible) {
        const match = item.album!.match(DISC_SUFFIX_RE);
        if (match) {
          const newAlbum = match[1].trim();
          const discNumber = parseInt(match[2], 10);
          try {
            await Promise.all([
              libraryApi.updateMetadata(item.id, { album: newAlbum }),
              libraryApi.updateAudioMetadata(item.id, { disc_number: discNumber }),
            ]);
          } catch {
            // continue with remaining items on failure
          }
        }
        done++;
        setFixDiscState({ phase: 'running', done, total });
      }
      invalidateLibraryQueries();
      setFixDiscState({ phase: 'done', count: done });
    } catch {
      setFixDiscState({ phase: 'error' });
    }
  };

  const handleResetMetadata = async () => {
    if (items.length === 0) return;
    const total = items.length;
    let done = 0;
    setResetMetaState({ phase: 'running', done: 0, total });
    try {
      for (const item of items) {
        try {
          await libraryApi.resetMetadata(item.id);
        } catch {
          // continue with remaining items
        }
        done++;
        setResetMetaState({ phase: 'running', done, total });
      }
      invalidateLibraryQueries();
      setResetMetaState({ phase: 'done', count: done });
    } catch {
      setResetMetaState({ phase: 'error' });
    }
  };

  const handleGroupByAlbum = async () => {
    const eligible = items.filter((i) => i.type === 'audio' && i.album);
    if (eligible.length === 0) return;
    const total = eligible.length;
    let done = 0;
    setGroupByAlbumState({ phase: 'running', done: 0, total });
    try {
      const allGroups = await groupsApi.listAll();
      const parentId = groupId ?? null;
      const nameToId = new Map<string, number>();
      for (const g of allGroups) {
        if (g.id != null && g.parent_id === parentId) {
          nameToId.set(g.name.toLowerCase(), g.id);
        }
      }
      const albumGroupIds = new Map<string, number>();
      const distinctAlbums = [...new Set(eligible.map((i) => i.album!))];
      for (const albumName of distinctAlbums) {
        const existing = nameToId.get(albumName.toLowerCase());
        if (existing !== undefined) {
          albumGroupIds.set(albumName, existing);
        } else {
          const created = await groupsApi.create({ name: albumName, parent_id: parentId ?? undefined });
          if (created.id != null) {
            albumGroupIds.set(albumName, created.id);
            nameToId.set(albumName.toLowerCase(), created.id);
          }
        }
      }
      for (const item of eligible) {
        const targetId = albumGroupIds.get(item.album!);
        if (targetId !== undefined) {
          try { await libraryApi.moveToGroup(item.id, targetId); } catch { /* continue */ }
        }
        done++;
        setGroupByAlbumState({ phase: 'running', done, total });
      }
      invalidateLibraryQueries();
      setGroupByAlbumState({ phase: 'done', count: done });
    } catch {
      setGroupByAlbumState({ phase: 'error' });
    }
  };

  const handleGenerateChapters = async () => {
    if (items.length === 0) return;
    const total = items.length;
    let done = 0;
    let found = 0;
    setGenerateChaptersState({ phase: 'running', done: 0, total });
    try {
      for (const item of items) {
        try {
          const result = await chaptersApi.generate(item.id);
          found += result.chapters_found;
        } catch { /* continue on individual failure */ }
        done++;
        setGenerateChaptersState({ phase: 'running', done, total });
      }
      setGenerateChaptersState({ phase: 'done', found, count: done });
    } catch {
      setGenerateChaptersState({ phase: 'error' });
    }
  };

  const autoFillParsed = onAutoFill
    ? items.map((item) => { const r = parseSeasonEpisode(item.path); return r ? { id: item.id, ...r } : null; }).filter((x): x is AutoFillItem => x !== null)
    : [];

  const hasAnyFilled = type === 'audio'
    ? !!(artist.trim() || album.trim() || genre.trim() || albumArtist.trim() || discNumber.trim() || tagsChanged)
    : !!(videoType !== null || rating.trim() || series.trim() || season.trim() || tagsChanged);

  const handleSave = () => {
    const fields: BulkEditFields = {};
    if (type === 'audio') {
      if (artist.trim())      fields.artist = artist.trim();
      if (album.trim())       fields.album = album.trim();
      if (genre.trim())       fields.genre = genre.trim();
      if (albumArtist.trim()) fields.album_artist = albumArtist.trim();
      if (discNumber.trim())  fields.disc_number = discNumber.trim();
    } else if (type === 'video') {
      if (videoType !== null) fields.video_type = videoType;
      if (rating.trim())    fields.rating = rating.trim();
      if (series.trim())    fields.series = series.trim();
      if (season.trim())    fields.season = season.trim();
    }
    if (tagsChanged) fields.tags = tags;
    onSave(fields);
  };

  const TagsField = () => (
    <View className="gap-1.5">
      <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">Tags</Text>
      <TagInput
        tags={tags}
        onChange={(t) => { setTags(t); setTagsChanged(true); }}
        suggestions={allTagsQuery.data ?? []}
        editing
      />
    </View>
  );

  return (
    <>
    <BottomSheet visible={visible} onClose={onClose} maxHeight="80%" gap={12} keyboardAvoiding>
      <Text className="text-xl font-semibold text-center text-text">
        Edit {items.length} {items.length === 1 ? 'Item' : 'Items'}
      </Text>
      <Text className="text-sm text-center text-text-secondary">Only filled fields will be updated.</Text>

      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {type === 'audio' && (
          <View className="gap-3 py-1">
            <Field label="Artist"       value={artist}      onChangeText={setArtist} />
            <Field label="Album"        value={album}       onChangeText={setAlbum} />
            <Field label="Genre"        value={genre}       onChangeText={setGenre} />
            <Field label="Album Artist" value={albumArtist} onChangeText={setAlbumArtist} />
            <Field label="Disc #"       value={discNumber}  onChangeText={setDiscNumber}  placeholder="1" />
            <TagsField />
          </View>
        )}
        {type === 'video' && (
          <View className="gap-3 py-1">
            <SegmentedControl<VideoType>
              label="Type"
              options={VIDEO_TYPES.map((t) => ({ value: t, label: t }))}
              value={videoType}
              onChange={(t) => setVideoType(videoType === t ? null : t)}
            />
            <Field label="Rating"      value={rating}      onChangeText={setRating}      placeholder="PG-13, TV-MA, …" />
            <Field label="Series"      value={series}      onChangeText={setSeries} />
            <Field label="Season"      value={season}      onChangeText={setSeason}      placeholder="1" />
            <TagsField />
          </View>
        )}
      </ScrollView>

      {type === 'audio' && (() => {
        const eligible = items.filter((i) => !i.has_timed_lyrics);
        const alreadyHave = items.length - eligible.length;
        const importing = lyricsImportState?.phase === 'importing';
        return (
          <View className="border border-border rounded-xl px-4 py-3 gap-2">
            <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">Timed Lyrics</Text>
            <Pressable
              className={`bg-background-elevated py-2.5 rounded-lg items-center${(eligible.length === 0 || importing) ? ' opacity-40' : ''}`}
              onPress={handleImportLyrics}
              disabled={eligible.length === 0 || importing}
            >
              {importing
                ? <ActivityIndicator color="#fff" size="small" />
                : <Text className="text-text text-sm font-medium">Import from LRCLIB</Text>}
            </Pressable>
            {lyricsImportState?.phase === 'importing' && (
              <Text className="text-xs text-center text-text-secondary">
                Searching {lyricsImportState.done} / {lyricsImportState.total}…
              </Text>
            )}
            {lyricsImportState?.phase === 'done' && (
              <Text className={`text-xs text-center${lyricsImportState.found > 0 ? ' text-[#30d158]' : ' text-[#ff9f0a]'}`}>
                {lyricsImportState.found > 0
                  ? `Found lyrics for ${lyricsImportState.found} of ${lyricsImportState.total} items`
                  : `No lyrics found on LRCLIB for these ${lyricsImportState.total} items`}
              </Text>
            )}
            {lyricsImportState?.phase === 'error' && (
              <Text className="text-xs text-center text-danger">Import failed. Please try again.</Text>
            )}
            {!lyricsImportState && eligible.length === 0 && (
              <Text className="text-xs text-center text-text-secondary">All selected items already have timed lyrics.</Text>
            )}
            {!lyricsImportState && eligible.length > 0 && alreadyHave > 0 && (
              <Text className="text-xs text-center text-text-secondary">
                {alreadyHave} item{alreadyHave !== 1 ? 's' : ''} with existing lyrics will be skipped.
              </Text>
            )}
          </View>
        );
      })()}

      {type !== null && (() => {
        const discEligible = items.filter((i) => i.album && DISC_SUFFIX_RE.test(i.album));
        const groupEligible = items.filter((i) => i.album);
        const discRunning = fixDiscState?.phase === 'running';
        const groupRunning = groupByAlbumState?.phase === 'running';
        const resetRunning = resetMetaState?.phase === 'running';
        const chapRunning = generateChaptersState?.phase === 'running';
        const tmdbApplicable = type === 'video' && (() => { const vt = items[0]?.video_metadata?.video_type; return vt === 'Movie' || vt === 'TV Episode'; })();
        return (
          <View className="border border-border rounded-xl px-4 py-3 gap-2">
            <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">Macros</Text>
            <ScrollView
              ref={macrosScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8 }}
            >
              {type === 'audio' && (
                <Pressable
                  className={`shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center${(discEligible.length === 0 || discRunning) ? ' opacity-40' : ''}`}
                  onPress={handleFixDiscNumber}
                  disabled={discEligible.length === 0 || discRunning}
                >
                  {discRunning ? <ActivityIndicator color="#fff" size="small" /> : <Text className="text-text text-sm font-medium">Fix Disc Number in Album Title</Text>}
                </Pressable>
              )}
              {type === 'audio' && (
                <Pressable
                  className={`shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center${(groupEligible.length === 0 || groupRunning) ? ' opacity-40' : ''}`}
                  onPress={handleGroupByAlbum}
                  disabled={groupEligible.length === 0 || groupRunning}
                >
                  {groupRunning ? <ActivityIndicator color="#fff" size="small" /> : <Text className="text-text text-sm font-medium">Group by Album</Text>}
                </Pressable>
              )}
              <Pressable
                className={`shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center${resetRunning ? ' opacity-40' : ''}`}
                onPress={handleResetMetadata}
                disabled={resetRunning}
              >
                {resetRunning ? <ActivityIndicator color="#fff" size="small" /> : <Text className="text-text text-sm font-medium">Reset Metadata from File</Text>}
              </Pressable>
              {Platform.OS === 'web' && (
                <Pressable
                  className={`shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center${coverArtState?.phase === 'uploading' ? ' opacity-40' : ''}`}
                  onPress={handleSetCoverArt}
                  disabled={coverArtState?.phase === 'uploading'}
                >
                  {coverArtState?.phase === 'uploading' ? <ActivityIndicator color="#fff" size="small" /> : <Text className="text-text text-sm font-medium">Set Image for All</Text>}
                </Pressable>
              )}
              {type === 'video' && onAutoFill && (
                <Pressable
                  className={`shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center${(autoFillParsed.length === 0 || isAutoFillPending) ? ' opacity-40' : ''}`}
                  onPress={() => autoFillParsed.length > 0 && onAutoFill(autoFillParsed)}
                  disabled={autoFillParsed.length === 0 || isAutoFillPending}
                >
                  {isAutoFillPending ? <ActivityIndicator color="#fff" size="small" /> : <Text className="text-text text-sm font-medium">Auto-fill Season &amp; Episode</Text>}
                </Pressable>
              )}
              {type === 'video' && (
                <Pressable
                  className={`shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center${chapRunning ? ' opacity-40' : ''}`}
                  onPress={handleGenerateChapters}
                  disabled={chapRunning}
                >
                  { chapRunning ? <ActivityIndicator color="#fff" size="small" /> : null }
                  <Text className="text-text text-sm font-medium">Generate Chapters</Text>
                </Pressable>
              )}
              {tmdbApplicable && (
                <Pressable
                  className="shrink-0 px-3.5 py-2 rounded-lg bg-background-elevated items-center justify-center"
                  onPress={() => setImagePickerVisible(true)}
                >
                  <Text className="text-text text-sm font-medium">Select Cover Art from TMDB</Text>
                </Pressable>
              )}
            </ScrollView>
            {coverArtState?.phase === 'uploading' && <Text className="text-xs text-center text-text-secondary">Uploading {coverArtState.done} / {coverArtState.total}…</Text>}
            {coverArtState?.phase === 'done' && <Text className="text-xs text-center text-[#30d158]">Cover art updated for {coverArtState.count} {coverArtState.count === 1 ? 'item' : 'items'}</Text>}
            {coverArtState?.phase === 'error' && <Text className="text-xs text-center text-danger">Updated {coverArtState.done}, failed {coverArtState.failed}</Text>}
            {discRunning && <Text className="text-xs text-center text-text-secondary">Fixing {fixDiscState.done} / {fixDiscState.total}…</Text>}
            {fixDiscState?.phase === 'done' && <Text className="text-xs text-center text-[#30d158]">Fixed {fixDiscState.count} {fixDiscState.count === 1 ? 'item' : 'items'}</Text>}
            {fixDiscState?.phase === 'error' && <Text className="text-xs text-center text-danger">Something went wrong. Please try again.</Text>}
            {groupRunning && <Text className="text-xs text-center text-text-secondary">Moving {groupByAlbumState.done} / {groupByAlbumState.total}…</Text>}
            {groupByAlbumState?.phase === 'done' && <Text className="text-xs text-center text-[#30d158]">Moved {groupByAlbumState.count} {groupByAlbumState.count === 1 ? 'item' : 'items'} into album groups</Text>}
            {groupByAlbumState?.phase === 'error' && <Text className="text-xs text-center text-danger">Something went wrong. Please try again.</Text>}
            {resetRunning && <Text className="text-xs text-center text-text-secondary">Resetting {resetMetaState.done} / {resetMetaState.total}…</Text>}
            {resetMetaState?.phase === 'done' && <Text className="text-xs text-center text-[#30d158]">Reset {resetMetaState.count} {resetMetaState.count === 1 ? 'item' : 'items'}</Text>}
            {resetMetaState?.phase === 'error' && <Text className="text-xs text-center text-danger">Something went wrong. Please try again.</Text>}
            {chapRunning && <Text className="text-xs text-center text-text-secondary">Processing {generateChaptersState.done} / {generateChaptersState.total}…</Text>}
            {generateChaptersState?.phase === 'done' && <Text className="text-xs text-center text-[#30d158]">Done — {generateChaptersState.found} chapter{generateChaptersState.found !== 1 ? 's' : ''} found across {generateChaptersState.count} {generateChaptersState.count === 1 ? 'item' : 'items'}</Text>}
            {generateChaptersState?.phase === 'error' && <Text className="text-xs text-center text-danger">Something went wrong. Please try again.</Text>}
          </View>
        );
      })()}

      {type === 'video' && onBulkTmdb && (
        <Pressable className="bg-[#555] py-3 rounded-[10px] items-center" onPress={onBulkTmdb}>
          <Text className="text-white text-lg font-semibold">Import from TMDB</Text>
        </Pressable>
      )}

      {isError && <Text className="text-sm text-center text-danger">Failed to save. Please try again.</Text>}

      <Pressable
        className={`bg-accent py-3.5 rounded-[10px] items-center${(!hasAnyFilled || isPending) ? ' opacity-40' : ''}`}
        onPress={handleSave}
        disabled={!hasAnyFilled || isPending}
      >
        {isPending
          ? <ActivityIndicator color="#fff" size="small" />
          : <Text className="text-white text-lg font-semibold">Save</Text>}
      </Pressable>
    </BottomSheet>

    <TmdbImagePickerSheet
      visible={imagePickerVisible}
      items={items}
      onClose={() => setImagePickerVisible(false)}
    />
    </>
  );
}
