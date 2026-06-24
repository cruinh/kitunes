import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Modal,
  Pressable,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { tmdb } from '@/lib/api';
import { accent } from '@/lib/tokens';
import StandardButton from './StandardButton';
import type { MediaItem } from '@/lib/types';
import { useArtworkStore } from '@/store/artworkStore';

type PosterImage = { file_path: string; poster_url: string };

type Eligibility =
  | { ok: true; kind: 'movie'; tmdbId: number }
  | { ok: true; kind: 'tv'; tmdbId: number; season: number }
  | { ok: false; reason: string };

function getEligibility(items: MediaItem[]): Eligibility {
  if (items.length === 0) return { ok: false, reason: 'No items selected.' };

  const videoType = items[0].video_metadata?.video_type;

  if (videoType === 'Movie') {
    const tmdbId = items[0].video_metadata?.tmdb_id;
    if (!tmdbId) return { ok: false, reason: 'Items must be linked to TMDB first. Re-import metadata to enable this feature.' };
    if (!items.every((i) => i.video_metadata?.tmdb_id === tmdbId))
      return { ok: false, reason: 'All selected movies must share the same TMDB entry.' };
    return { ok: true, kind: 'movie', tmdbId };
  }

  if (videoType === 'TV Episode') {
    const tmdbId = items[0].video_metadata?.tmdb_id;
    const season = items[0].video_metadata?.season;
    if (!tmdbId) return { ok: false, reason: 'Items must be linked to TMDB first. Re-import metadata to enable this feature.' };
    if (season == null) return { ok: false, reason: 'Items must have a season number set.' };
    if (!items.every((i) => i.video_metadata?.tmdb_id === tmdbId && i.video_metadata?.season === season))
      return { ok: false, reason: 'All selected episodes must belong to the same series and season.' };
    return { ok: true, kind: 'tv', tmdbId, season };
  }

  return { ok: false, reason: 'Cover art selection from TMDB is only available for Movies and TV Episodes.' };
}

type ApplyState =
  | { phase: 'applying'; done: number; total: number }
  | { phase: 'done'; count: number }
  | { phase: 'error' };

const COLS = 3;
const GAP = 8;
const PADDING = 12;

type Props = {
  visible: boolean;
  items: MediaItem[];
  onClose: () => void;
};

export function TmdbImagePickerSheet({ visible, items, onClose }: Props) {
  const { width } = useWindowDimensions();
  const bumpArtwork = useArtworkStore((s) => s.bumpVersion);

  const [images, setImages] = useState<PosterImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [applyState, setApplyState] = useState<ApplyState | null>(null);

  const eligibility = getEligibility(items);
  const cellWidth = Math.floor((width - PADDING * 2 - GAP * (COLS - 1)) / COLS);
  const cellHeight = Math.floor(cellWidth * 1.5);

  useEffect(() => {
    if (!visible) {
      setImages([]);
      setFetchError(null);
      setSelected(null);
      setApplyState(null);
      return;
    }
    if (!eligibility.ok) return;

    let cancelled = false;
    setLoading(true);
    setFetchError(null);

    const fetchImages = async () => {
      try {
        const imgs = eligibility.kind === 'movie'
          ? await tmdb.movieImages(eligibility.tmdbId)
          : await tmdb.tvSeasonImages(eligibility.tmdbId, eligibility.season);
        if (!cancelled) setImages(imgs);
      } catch {
        if (!cancelled) setFetchError('Failed to load images from TMDB.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchImages();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, items]);

  const handleApply = async () => {
    if (!selected || applyState?.phase === 'applying') return;
    const total = items.length;
    let done = 0;
    setApplyState({ phase: 'applying', done: 0, total });
    try {
      for (const item of items) {
        try {
          await tmdb.importPoster(item.id, selected);
          bumpArtwork(item.id);
        } catch { /* continue on individual failure */ }
        done++;
        setApplyState({ phase: 'applying', done, total });
      }
      setApplyState({ phase: 'done', count: done });
    } catch {
      setApplyState({ phase: 'error' });
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-background">

        <View className="flex-row items-center px-4 py-2.5 border-b border-hairline border-border">
          <StandardButton
            text="Close"
            onPress={onClose}
            className="w-16 justify-center"
            textClassName="text-base font-medium text-accent"
          />
          <View className="flex-1 items-center">
            <Text className="text-base font-semibold text-text">Select Cover Art</Text>
          </View>
          <View className="w-16" />
        </View>

        {!eligibility.ok ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-base text-center text-text-secondary">{eligibility.reason}</Text>
          </View>
        ) : loading ? (
          <View className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color={accent} />
          </View>
        ) : fetchError ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-base text-center text-danger">{fetchError}</Text>
          </View>
        ) : images.length === 0 ? (
          <View className="flex-1 items-center justify-center px-8">
            <Text className="text-base text-center text-text-secondary">No images found on TMDB.</Text>
          </View>
        ) : (
          <>
            <FlatList
              data={images}
              keyExtractor={(item) => item.file_path}
              numColumns={COLS}
              columnWrapperStyle={{ gap: GAP }}
              contentContainerStyle={{ padding: PADDING, gap: GAP, paddingBottom: 120 }}
              renderItem={({ item }) => {
                const isSelected = selected === item.file_path;
                return (
                  <Pressable
                    style={{ width: cellWidth }}
                    onPress={() => { setSelected(item.file_path); setApplyState(null); }}
                  >
                    <Image
                      source={{ uri: item.poster_url }}
                      style={{
                        width: cellWidth,
                        height: cellHeight,
                        borderRadius: 6,
                        borderWidth: isSelected ? 2 : 0,
                        borderColor: accent,
                      }}
                    />
                    {isSelected && (
                      <View
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-accent items-center justify-center"
                      >
                        <FontAwesome name="check" size={11} color="#fff" />
                      </View>
                    )}
                  </Pressable>
                );
              }}
            />

            <View className="absolute bottom-0 left-0 right-0 p-4 pb-8 border-t border-hairline border-border bg-background gap-2">
              {applyState?.phase === 'applying' && (
                <Text className="text-xs text-center text-text-secondary">
                  Applying {applyState.done} / {applyState.total}…
                </Text>
              )}
              {applyState?.phase === 'done' && (
                <Text className="text-xs text-center text-[#30d158]">
                  Applied to {applyState.count} {applyState.count === 1 ? 'item' : 'items'}
                </Text>
              )}
              {applyState?.phase === 'error' && (
                <Text className="text-xs text-center text-danger">Failed to apply. Please try again.</Text>
              )}
              <Pressable
                className={`bg-accent py-3 rounded-[10px] items-center${(!selected || applyState?.phase === 'applying') ? ' opacity-40' : ''}`}
                onPress={handleApply}
                disabled={!selected || applyState?.phase === 'applying'}
              >
                {applyState?.phase === 'applying'
                  ? <ActivityIndicator color="#fff" size="small" />
                  : <Text className="text-white text-base font-semibold">
                      Apply to {items.length} {items.length === 1 ? 'Item' : 'Items'}
                    </Text>}
              </Pressable>
            </View>
          </>
        )}

      </View>
    </Modal>
  );
}
