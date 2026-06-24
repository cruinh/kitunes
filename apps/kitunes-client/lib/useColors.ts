import { useAppColorScheme } from './useAppColorScheme';

const dark = {
  text: '#fff',
  textSecondary: '#aaa',
  textDim: '#888',
  icon: '#fff',
  iconSecondary: '#888',
  iconDisabled: '#444',
  seekFill: '#fff',
  seekTrack: '#444',
};

const light = {
  text: '#000',
  textSecondary: '#555',
  textDim: '#999',
  icon: '#000',
  iconSecondary: '#555',
  iconDisabled: '#c7c7cc',
  seekFill: '#000',
  seekTrack: '#d1d1d6',
};

export type Colors = typeof dark;

export function useColors(): Colors {
  const scheme = useAppColorScheme();
  return scheme === 'dark' ? dark : light;
}
