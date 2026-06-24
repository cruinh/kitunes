import FontAwesome from '@expo/vector-icons/FontAwesome';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { library, type TagFilter } from '@/lib/api';
import { accent } from '@/lib/tokens';
import StandardButton from './StandardButton';

type Props = {
  filter: TagFilter;
  onChange: (filter: TagFilter) => void;
};

export function TagFilterPanel({ filter, onChange }: Props) {
  const tagsQuery = useQuery({ queryKey: ['all-tags'], queryFn: library.listAllTags });
  const tags = tagsQuery.data ?? [];

  const toggle = (tag: string, list: 'include' | 'exclude') => {
    const other: 'include' | 'exclude' = list === 'include' ? 'exclude' : 'include';
    const isActive = filter[list].includes(tag);
    onChange({
      ...filter,
      [list]: isActive ? filter[list].filter((t) => t !== tag) : [...filter[list], tag],
      [other]: filter[other].filter((t) => t !== tag),
    });
  };

  const hasFilter = filter.include.length > 0 || filter.exclude.length > 0;

  return (
    <View className="flex-1 bg-background border-r border-border">
      <View className="px-4 pt-12 pb-3 flex-row items-center justify-between border-b border-border">
        <Text className="text-base font-semibold text-text">Filter by Tag</Text>
        {hasFilter && (
          <StandardButton
            text="Clear"
            onPress={() => onChange({ include: [], exclude: [] })}
          />
        )}
      </View>

      {tagsQuery.isPending && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={accent} />
        </View>
      )}

      {!tagsQuery.isPending && tags.length === 0 && (
        <View className="flex-1 items-center justify-center px-6">
          <Text className="text-sm text-text-secondary text-center">No tags found. Add tags to items in your library to use this filter.</Text>
        </View>
      )}

      {tags.length > 0 && (
        <>
          <View className="px-4 pt-3 pb-1 flex-row gap-6">
            <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary w-5 text-center">+</Text>
            <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary w-5 text-center">−</Text>
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {tags.map((tag) => {
              const included = filter.include.includes(tag);
              const excluded = filter.exclude.includes(tag);
              return (
                <View
                  key={tag}
                  className="flex-row items-center px-4 py-2.5 gap-3 border-b border-hairline border-border"
                >
                  <Pressable
                    onPress={() => toggle(tag, 'include')}
                    hitSlop={6}
                    className={`w-7 h-7 rounded-full border items-center justify-center ${included ? 'bg-accent border-accent' : 'border-border bg-background-elevated'}`}
                  >
                    {included && <FontAwesome name="check" size={11} color="#fff" />}
                  </Pressable>
                  <Pressable
                    onPress={() => toggle(tag, 'exclude')}
                    hitSlop={6}
                    className={`w-7 h-7 rounded-full border items-center justify-center ${excluded ? 'bg-danger border-danger' : 'border-border bg-background-elevated'}`}
                  >
                    {excluded && <FontAwesome name="times" size={11} color="#fff" />}
                  </Pressable>
                  <Text className="flex-1 text-[15px] text-text" numberOfLines={1}>{tag}</Text>
                </View>
              );
            })}
          </ScrollView>
        </>
      )}
    </View>
  );
}
