import { useState } from 'react';
import {
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { LyricLine } from '@/lib/types';
import { useColors } from '@/lib/useColors';
import { accent } from '@/lib/tokens';

export type EditLine = { text: string; start_ms: number | null };

function formatMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const cs = Math.floor((ms % 1000) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '00')}`;
}

export function TimingEditor({
  initialLines,
  positionMs,
  onSave,
  onCancel,
}: {
  initialLines: EditLine[];
  positionMs: number;
  onSave: (lines: LyricLine[]) => void;
  onCancel: () => void;
}) {
  const colors = useColors();
  const [lines, setLines] = useState<EditLine[]>(initialLines);

  const mark = (index: number) => {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, start_ms: positionMs } : l))
    );
  };

  const updateText = (index: number, text: string) => {
    setLines((prev) =>
      prev.map((l, i) => (i === index ? { ...l, text } : l))
    );
  };

  const save = () => {
    const timed = lines
      .filter((l): l is LyricLine => l.start_ms !== null)
      .sort((a, b) => a.start_ms - b.start_ms);
    onSave(timed);
  };

  return (
    <View className="flex-1 w-full">
      <ScrollView
        className="flex-1"
        contentContainerStyle={{ paddingBottom: 8 }}
        keyboardShouldPersistTaps="handled"
      >
        {lines.map((line, i) => (
          <View key={i} className="flex-row items-center py-2 gap-2.5 border-b border-hairline border-border">
            <Pressable
              className="px-2 py-1 rounded-md bg-background-elevated items-center"
              style={{ minWidth: 80 }}
              onPress={() => mark(i)}
            >
              <Text style={{ fontSize: 12, color: accent, fontFamily: 'monospace' as any }}>
                {line.start_ms !== null ? formatMs(line.start_ms) : '—:——.——'}
              </Text>
            </Pressable>
            <TextInput
              className="flex-1 text-sm text-text"
              value={line.text}
              onChangeText={(text) => updateText(i, text)}
              multiline
              autoCorrect={false}
              autoCapitalize="none"
              placeholderTextColor={colors.textDim}
            />
          </View>
        ))}
      </ScrollView>
      <View className="flex-row gap-2.5 pt-2.5 px-1">
        <Pressable
          className="flex-1 py-2.5 rounded-lg items-center bg-background-elevated"
          onPress={onCancel}
        >
          <Text className="text-base text-text-secondary">Cancel</Text>
        </Pressable>
        <Pressable
          className="flex-1 py-2.5 rounded-lg items-center bg-accent"
          onPress={save}
        >
          <Text className="text-white text-base font-semibold">Save</Text>
        </Pressable>
      </View>
    </View>
  );
}
