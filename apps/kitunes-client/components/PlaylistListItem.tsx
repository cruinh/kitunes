import FontAwesome from '@expo/vector-icons/FontAwesome';
import { Pressable, Text, View } from 'react-native';

import type { PlaylistSummary } from '../lib/types';
import { useColors } from '../lib/useColors';
import StandardButton from './StandardButton';

type Props = {
  playlist: PlaylistSummary;
  onPress: () => void;
  onPlay: () => void;
};

function TypeIcon({ contentType }: { contentType: PlaylistSummary['content_type'] }) {
  const colors = useColors();
  if (contentType === 'audio') {
    return <FontAwesome name="music" size={14} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />;
  }
  if (contentType === 'video') {
    return <FontAwesome name="film" size={14} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />;
  }
  if (contentType === 'mixed') {
    return <FontAwesome name="th-list" size={14} color={colors.iconSecondary} style={{ width: 18, textAlign: 'center' }} />;
  }
  return <View style={{ width: 18 }} />;
}

export function PlaylistListItem({ playlist, onPress, onPlay }: Props) {
  const colors = useColors();
  return (
    <Pressable className="flex-row items-center px-4 py-3.5 gap-3" onPress={onPress}>
      <TypeIcon contentType={playlist.content_type} />
      <View className="flex-1">
        <Text className="text-base font-medium text-text" numberOfLines={1}>
          {playlist.name}
        </Text>
        <Text className="text-sm mt-[2px] text-text-secondary">
          {playlist.item_count} {playlist.item_count === 1 ? 'item' : 'items'}
        </Text>
      </View>
      <StandardButton
        icon={{ name: 'play', size: 16, color: colors.iconSecondary }}
        onPress={onPlay}
        className="p-1"
      />
    </Pressable>
  );
}
