import { View, Text } from 'react-native';

export type DonutSlice = {
  label: string;
  bytes: number;
  color: string;
};

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function DonutChart({ slices, size = 180 }: { slices: DonutSlice[]; size?: number }) {
  const total = slices.reduce((s, sl) => s + sl.bytes, 0);

  const gradient = total === 0
    ? '#888 0deg 360deg'
    : slices.reduce<{ parts: string[]; angle: number }>((acc, sl) => {
        const deg = (sl.bytes / total) * 360;
        const start = acc.angle;
        const end = start + deg;
        acc.parts.push(`${sl.color} ${start.toFixed(2)}deg ${end.toFixed(2)}deg`);
        acc.angle = end;
        return acc;
      }, { parts: [], angle: 0 }).parts.join(', ');

  const thickness = size * 0.18;
  const innerSize = size - thickness * 2;

  return (
    <View style={{ alignItems: 'center', gap: 20 }}>
      {/* @ts-ignore — web-only div */}
      <div style={{ position: 'relative', width: size, height: size, borderRadius: '50%', background: `conic-gradient(${gradient})` }}>
        {/* @ts-ignore */}
        <div style={{
          position: 'absolute',
          top: thickness,
          left: thickness,
          width: innerSize,
          height: innerSize,
          borderRadius: '50%',
          background: 'var(--color-background)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          gap: 2,
        }}>
          {/* @ts-ignore */}
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{formatBytes(total)}</span>
          {/* @ts-ignore */}
          <span style={{ fontSize: 10, color: 'var(--color-text-secondary)', textTransform: 'uppercase', letterSpacing: '0.4px' }}>total</span>
        </div>
      </div>

      <View style={{ gap: 6, width: '100%' }}>
        {slices.filter(sl => sl.bytes > 0).map(sl => (
          <View key={sl.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: sl.color, flexShrink: 0 }} />
            <Text style={{ flex: 1, fontSize: 13, color: 'var(--color-text)' as any }}>{sl.label}</Text>
            <Text style={{ fontSize: 13, color: 'var(--color-text-secondary)' as any }}>{formatBytes(sl.bytes)}</Text>
            <Text style={{ fontSize: 11, color: 'var(--color-text-dim)' as any, width: 36, textAlign: 'right' }}>
              {total > 0 ? `${((sl.bytes / total) * 100).toFixed(1)}%` : '—'}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
