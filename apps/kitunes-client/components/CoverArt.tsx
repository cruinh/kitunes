import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

import { artwork } from '../lib/api';
import { useColors } from '../lib/useColors';
import { useArtworkStore } from '../store/artworkStore';

type Props = {
  id: number | null;
  size?: number;
  /** Override width for non-square aspect ratios (height stays as `size`). */
  width?: number;
  style?: StyleProp<ViewStyle>;
  /** Increment to force the image to re-fetch (e.g. after a cover art update). */
  cacheBust?: number;
};

export function CoverArt({ id, size = 48, width, style, cacheBust }: Props) {
  const colors = useColors();
  const storeVersion = useArtworkStore((s) => s.versions[id ?? -1] ?? 0);
  const effectiveCacheBust = (cacheBust ?? 0) + storeVersion || undefined;
  const [error, setError] = useState(false);

  const w = width ?? size;
  const h = size;
  const radius = Math.min(w, h) * 0.1;

  useEffect(() => {
    setError(false);
  }, [id, effectiveCacheBust]);

  if (id == null || error) {
    return (
      <View
        className="items-center justify-center bg-background-elevated"
        style={[{ width: w, height: h, borderRadius: radius }, style]}
      >
        <FontAwesome name="music" size={Math.min(w, h) * 0.45} color={colors.iconSecondary} />
      </View>
    );
  }

  return (
    <Image
      source={{ uri: artwork.url(id, effectiveCacheBust) }}
      style={[{ width: w, height: h, borderRadius: radius }, style]}
      onError={() => setError(true)}
    />
  );
}
