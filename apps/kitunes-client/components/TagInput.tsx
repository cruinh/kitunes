import React, { useState, useRef } from 'react';
import { View, Text, TextInput, Pressable, ScrollView } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import { useColors } from '@/lib/useColors';
import { accent } from '@/lib/tokens';

type Props = {
  tags: string[];
  onChange: (tags: string[]) => void;
  suggestions?: string[];
  editing: boolean;
};

export function TagInput({ tags, onChange, suggestions = [], editing }: Props) {
  const colors = useColors();
  const [input, setInput] = useState('');
  const inputRef = useRef<TextInput>(null);

  const commit = (raw: string) => {
    const value = raw.trim().toLowerCase();
    if (!value || tags.includes(value)) {
      setInput('');
      return;
    }
    onChange([...tags, value]);
    setInput('');
  };

  const remove = (tag: string) => {
    onChange(tags.filter((t) => t !== tag));
  };

  const filtered = suggestions.filter(
    (s) => s.includes(input.toLowerCase()) && !tags.includes(s)
  );

  if (!editing) {
    if (tags.length === 0) return null;
    return (
      <View className="flex-row flex-wrap gap-1.5 py-1">
        {tags.map((tag) => (
          <View key={tag} className="px-2.5 py-1 rounded-full bg-background-elevated border border-border">
            <Text className="text-[13px] text-text-secondary">{tag}</Text>
          </View>
        ))}
      </View>
    );
  }

  return (
    <View className="gap-2">
      {tags.length > 0 && (
        <View className="flex-row flex-wrap gap-1.5">
          {tags.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => remove(tag)}
              className="flex-row items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent"
            >
              <Text className="text-[13px] text-white font-medium">{tag}</Text>
              <FontAwesome name="times" size={10} color="rgba(255,255,255,0.8)" />
            </Pressable>
          ))}
        </View>
      )}

      <View className="border border-border rounded-lg bg-background-secondary overflow-hidden">
        <TextInput
          ref={inputRef}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => commit(input)}
          placeholder="Add tag…"
          placeholderTextColor={colors.textDim}
          returnKeyType="done"
          blurOnSubmit={false}
          className="px-3 py-2.5 text-[15px] text-text"
        />
        {input.length > 0 && (
          <Pressable
            onPress={() => commit(input)}
            className="absolute right-2.5 top-0 bottom-0 justify-center"
          >
            <FontAwesome name="plus-circle" size={18} color={accent} />
          </Pressable>
        )}
      </View>

      {input.length > 0 && filtered.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-row"
          keyboardShouldPersistTaps="always"
        >
          <View className="flex-row gap-1.5">
            {filtered.slice(0, 10).map((s) => (
              <Pressable
                key={s}
                onPress={() => commit(s)}
                className="px-2.5 py-1 rounded-full border border-border bg-background-elevated"
              >
                <Text className="text-[13px] text-text-secondary">{s}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}
