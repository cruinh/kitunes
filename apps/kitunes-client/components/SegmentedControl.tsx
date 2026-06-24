import { Pressable, Text, View } from 'react-native';

type Option<T> = { value: T; label: string };

export function SegmentedControl<T>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: Option<T>[];
  value: T | null | undefined;
  onChange: (v: T) => void;
}) {
  return (
    <View className="gap-1.5">
      {label != null && (
        <Text className="text-2xs font-semibold uppercase tracking-[0.5px] text-text-secondary">
          {label}
        </Text>
      )}
      <View className="flex-row rounded-[10px] border-hairline overflow-hidden bg-pill-background border-pill-border">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <Pressable
              key={String(opt.value)}
              onPress={() => onChange(opt.value)}
              className={`flex-1 items-center py-1.5${active ? ' bg-accent' : ''}`}
            >
              <Text className={`text-sm font-semibold${active ? ' text-white' : ' text-text-secondary'}`}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
