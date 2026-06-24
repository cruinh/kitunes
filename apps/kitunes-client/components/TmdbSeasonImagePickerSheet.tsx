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

type PosterImage = { file_path: string; poster_url: string };

type ApplyState =
  | { phase: 'applying' }
  | { phase: 'done' }
  | { phase: 'error' };

const COLS = 6;
const GAP = 8;
const PADDING = 12;

type Props = {
  visible: boolean;
  showId: number;
  seasonNum: number;
  tmdbSeriesId: number;
  onClose: () => void;
  onApplied: () => void;
};

export function TmdbSeasonImagePickerSheet({ visible, showId, seasonNum, tmdbSeriesId, onClose, onApplied }: Props) {
  const { width } = useWindowDimensions();

  const [images, setImages] = useState<PosterImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [applyState, setApplyState] = useState<ApplyState | null>(null);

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

    let cancelled = false;
    setLoading(true);
    setFetchError(null);

    tmdb.tvSeasonImages(tmdbSeriesId, seasonNum)
      .then((imgs) => { if (!cancelled) setImages(imgs); })
      .catch(() => { if (!cancelled) setFetchError('Failed to load images from TMDB.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [visible, tmdbSeriesId, seasonNum]);

  const handleApply = async () => {
    if (!selected || applyState?.phase === 'applying') return;
    setApplyState({ phase: 'applying' });
    try {
      await tmdb.importSeasonPoster(showId, seasonNum, selected);
      setApplyState({ phase: 'done' });
      onApplied();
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

        {loading ? (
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
                      <View className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-accent items-center justify-center">
                        <FontAwesome name="check" size={11} color="#fff" />
                      </View>
                    )}
                  </Pressable>
                );
              }}
            />

            <View className="absolute bottom-0 left-0 right-0 p-4 pb-8 border-t border-hairline border-border bg-background gap-2">
              {applyState?.phase === 'done' && (
                <Text className="text-xs text-center text-[#30d158]">Cover art updated.</Text>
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
                  : <Text className="text-white text-base font-semibold">Apply</Text>}
              </Pressable>
            </View>
          </>
        )}

      </View>
    </Modal>
  );
}
