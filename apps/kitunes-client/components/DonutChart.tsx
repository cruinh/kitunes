import { View, Text } from 'react-native';

export type DonutSlice = {
  label: string;
  bytes: number;
  color: string;
};

// Native fallback — simple legend list without the chart visual.
export function DonutChart({ slices }: { slices: DonutSlice[]; size?: number }) {
  const total = slices.reduce((s, sl) => s + sl.bytes, 0);
  return (
    <View style={{ gap: 6 }}>
      {slices.filter(sl => sl.bytes > 0).map(sl => (
        <View key={sl.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: sl.color }} />
          <Text style={{ flex: 1, fontSize: 13 }}>{sl.label}</Text>
          <Text style={{ fontSize: 11, opacity: 0.6 }}>
            {total > 0 ? `${((sl.bytes / total) * 100).toFixed(1)}%` : '—'}
          </Text>
        </View>
      ))}
    </View>
  );
}
