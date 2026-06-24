import { Pressable, Text, View } from 'react-native';
import { BottomSheet } from './BottomSheet';
import { useUiStore } from '@/store/uiStore';
import { FONT_SCALE_STEPS, DEFAULT_FONT_SCALE } from '@/lib/fontScale';

type Props = { visible: boolean; onClose: () => void };

export function FontSizeSheet({ visible, onClose }: Props) {
  const { fontScale, setFontScale } = useUiStore();

  const currentIdx = FONT_SCALE_STEPS.indexOf(fontScale);
  const canDecrease = currentIdx > 0;
  const canIncrease = currentIdx < FONT_SCALE_STEPS.length - 1;
  const isDefault   = fontScale === DEFAULT_FONT_SCALE;

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Font Size" gap={16}>
      <View className="rounded-[10px] border border-hairline border-border p-4 gap-1.5 bg-background-secondary">
        <Text className="text-xl font-medium text-text">The quick brown fox</Text>
        <Text className="text-sm text-text-secondary">Subtitle · Metadata label</Text>
      </View>

      <View className="flex-row items-center gap-3">
        <Pressable
          className={`flex-1 py-3.5 rounded-[10px] items-center justify-center bg-background-secondary${!canDecrease ? ' opacity-[0.35]' : ''}`}
          onPress={() => canDecrease && setFontScale(FONT_SCALE_STEPS[currentIdx - 1])}
          disabled={!canDecrease}
        >
          <Text className="text-base font-semibold text-text">A</Text>
        </Pressable>

        <Pressable
          className={`flex-1 py-3.5 rounded-[10px] border border-hairline border-border items-center justify-center${isDefault ? ' opacity-[0.35]' : ''}`}
          onPress={() => setFontScale(DEFAULT_FONT_SCALE)}
          disabled={isDefault}
        >
          <Text className="text-base font-medium text-text-secondary">Reset</Text>
        </Pressable>

        <Pressable
          className={`py-3.5 rounded-[10px] items-center justify-center bg-background-secondary${!canIncrease ? ' opacity-[0.35]' : ''}`}
          style={{ flex: 1.5 }}
          onPress={() => canIncrease && setFontScale(FONT_SCALE_STEPS[currentIdx + 1])}
          disabled={!canIncrease}
        >
          <Text className="text-[22px] font-semibold text-text">A</Text>
        </Pressable>
      </View>

      <Text className="text-sm text-center text-text-dim">
        {Math.round(fontScale * 100)}%{canDecrease || canIncrease ? '' : ' · Maximum size reached'}
      </Text>
    </BottomSheet>
  );
}
