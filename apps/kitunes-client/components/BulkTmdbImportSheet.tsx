import { useEffect, useState } from 'react';
import { Modal, Text, View } from 'react-native';

import { TmdbImportContent } from './TmdbImportSheet';
import type { MediaItem } from '../lib/types';
import { useColors } from '../lib/useColors';
import { accent } from '../lib/tokens';
import StandardButton from './StandardButton';

type Props = {
  visible: boolean;
  items: MediaItem[];
  onClose: () => void;
};

export function BulkTmdbImportSheet({ visible, items, onClose }: Props) {
  const colors = useColors();
  const [index, setIndex] = useState(0);
  const [savedSearchType, setSavedSearchType] = useState<'movie' | 'tv' | null>(null);

  useEffect(() => {
    if (visible) {
      setIndex(0);
      setSavedSearchType(null);
    }
  }, [visible]);

  const current = items[index] ?? items[0];
  if (!current) return null;

  const isLast = index >= items.length - 1;
  const canGoPrev = index > 0;
  const canGoNext = !isLast;

  const advance = () => {
    if (isLast) onClose();
    else setIndex((i) => i + 1);
  };

  const filename = current.path.split('/').pop() ?? current.path;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-background">

        {/* Pager header */}
        <View className="flex-row items-center px-4 py-2.5 border-b border-hairline border-border">
          <StandardButton
            text="Cancel"
            onPress={onClose}
            className="w-16 justify-center"
            textClassName="text-base font-medium text-accent"
          />

          <View className="flex-1 items-center gap-0.5">
            <Text className="text-base font-semibold text-text">Import from TMDB</Text>
            <View className="flex-row items-center gap-2.5">
              <StandardButton
                icon={{ name: 'chevron-left', size: 13, color: canGoPrev ? accent : colors.iconDisabled }}
                onPress={() => setIndex((i) => i - 1)}
                disabled={!canGoPrev}
              />
              <Text className="text-sm text-text-secondary">{index + 1} of {items.length}</Text>
              <StandardButton
                icon={{ name: 'chevron-right', size: 13, color: canGoNext ? accent : colors.iconDisabled }}
                onPress={() => setIndex((i) => i + 1)}
                disabled={!canGoNext}
              />
            </View>
            <Text
              className="text-[11px] text-text-dim max-w-[260px]"
              style={{ fontFamily: 'monospace' as any }}
              numberOfLines={1}
            >
              {filename}
            </Text>
          </View>

          <StandardButton
            text={isLast ? 'Done' : 'Skip'}
            onPress={advance}
            className="w-16 items-end"
            textClassName="text-base font-medium text-accent"
          />
        </View>

        <TmdbImportContent
          key={`${index}-${current.id}`}
          mediaId={current.id}
          currentTitle={current.title ?? null}
          currentSeries={current.video_metadata?.series ?? null}
          currentVideoType={current.video_metadata?.video_type ?? null}
          currentSeason={current.video_metadata?.season ?? null}
          currentEpisode={current.video_metadata?.episode ?? null}
          currentTmdbId={current.video_metadata?.tmdb_id ?? null}
          visible={visible}
          onDone={advance}
          initialSearchType={savedSearchType ?? undefined}
          onSearchTypeChange={setSavedSearchType}
        />

      </View>
    </Modal>
  );
}
